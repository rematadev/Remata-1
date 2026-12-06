// Server-only by intent ("server-only" is not installed): it reads the session
// access token, which the server already validated with auth.getUser().

/** How long after an SMS code (or a sign-in) a session may set or change the password. */
export const VENTANA_CODIGO_RECIENTE_SEGUNDOS = 10 * 60;

// Tolerated clock skew between the auth server and this server.
const DESFASE_RELOJ_SEGUNDOS = 60;

// Supabase Auth records phone OTP sign-ins (verifyOtp type 'sms') as amr
// method 'otp' and signInWithPassword as 'password'; verified against the local stack.
const METODO_CODIGO_SMS = "otp";

/** Methods accepted by /auth/actualizar-contrasena: a fresh password sign-in or SMS code. */
export const METODOS_INGRESO_RECIENTE: readonly string[] = ["password", METODO_CODIGO_SMS];

type ClienteConSesion = {
	auth: {
		getSession: () => Promise<{
			data: { session: { access_token: string } | null };
			error: unknown;
		}>;
	};
};

function decodificarPayload(token: string): unknown {
	const partes = token.split(".");

	if (partes.length !== 3 || !partes[1]) {
		return null;
	}

	try {
		const base64 = partes[1].replace(/-/g, "+").replace(/_/g, "/");
		const binario = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "="));
		const bytes = Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
		const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
		return payload;
	} catch {
		// Malformed token: treated as "no recent authentication".
		return null;
	}
}

function esEntradaReciente(entrada: unknown, metodos: readonly string[], ahoraSegundos: number) {
	if (typeof entrada !== "object" || entrada === null) {
		return false;
	}

	const { method, timestamp } = entrada as { method?: unknown; timestamp?: unknown };

	if (typeof method !== "string" || !metodos.includes(method) || typeof timestamp !== "number") {
		return false;
	}

	const antiguedad = ahoraSegundos - timestamp;
	return antiguedad <= VENTANA_CODIGO_RECIENTE_SEGUNDOS && antiguedad >= -DESFASE_RELOJ_SEGUNDOS;
}

/**
 * True when the JWT amr claim has one of `metodos` from the last 10 minutes.
 * The signature is not checked here: call it only with the token of a session
 * that auth.getUser() already accepted.
 */
export function tokenTieneAutenticacionReciente(
	accessToken: string,
	metodos: readonly string[],
	ahoraMs: number = Date.now(),
) {
	const payload = decodificarPayload(accessToken);

	if (typeof payload !== "object" || payload === null) {
		return false;
	}

	const amr: unknown = (payload as { amr?: unknown }).amr;

	if (!Array.isArray(amr)) {
		return false;
	}

	const ahoraSegundos = Math.floor(ahoraMs / 1000);
	return amr.some((entrada) => esEntradaReciente(entrada, metodos, ahoraSegundos));
}

/** SMS code only (method 'otp'): nueva-contrasena and crear-acceso. */
export function tokenTieneCodigoReciente(accessToken: string, ahoraMs: number = Date.now()) {
	return tokenTieneAutenticacionReciente(accessToken, [METODO_CODIGO_SMS], ahoraMs);
}

/** Call after auth.getUser() succeeded on the same client. */
export async function sesionTieneAutenticacionReciente(
	supabase: ClienteConSesion,
	metodos: readonly string[],
) {
	const {
		data: { session },
		error,
	} = await supabase.auth.getSession();

	if (error || !session) {
		return false;
	}

	return tokenTieneAutenticacionReciente(session.access_token, metodos);
}

/** Call after auth.getUser() succeeded on the same client. */
export function sesionTieneCodigoReciente(supabase: ClienteConSesion) {
	return sesionTieneAutenticacionReciente(supabase, [METODO_CODIGO_SMS]);
}
