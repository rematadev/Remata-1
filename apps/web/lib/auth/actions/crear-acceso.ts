"use server";

import { redirect } from "next/navigation";
import type { CrearAccesoActionState } from "@/lib/auth/actions/crear-acceso-state";
import { leerAlta, rutaAlta } from "@/lib/auth/alta";
import { conAviso } from "@/lib/auth/avisos";
import { borrarCookieAlta } from "@/lib/supabase/alta";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { sesionTieneCodigoReciente } from "@/lib/auth/codigo-reciente";
import { CONTRASENA_FILTRADA, contrasenaFiltrada } from "@/lib/auth/contrasena-filtrada";
import { marcarContrasenaActualizada } from "@/lib/auth/marcar-contrasena-actualizada";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createServerSupabaseClient, type SupabasePublicClient } from "@/lib/supabase/server";
import {
	NOMBRE_USUARIO_FORMATO_MENSAJE,
	nombreUsuarioSchema,
} from "@/lib/validations/auth/nombre-usuario";
import { nuevaContrasenaSchema } from "@/lib/validations/auth/nueva-contrasena";
import { CONTRASENA_NO_CUMPLE_REQUISITOS } from "@/lib/validations/auth/password";

const REVISAR_DATOS = "Revisá los datos marcados.";
const MISMA_CONTRASENA = "La contraseña nueva tiene que ser distinta a la anterior.";
const SESION_VENCIDA = "Tu sesión venció. Entrá de nuevo con tu código.";
const MARCA_PENDIENTE = "Guardamos tu contraseña, pero no pudimos terminar. Intentá de nuevo.";
const ALTA_SIN_CONFIRMAR = "No pudimos confirmar el alta. Contactá a soporte antes de volver a intentar.";
const USUARIO_EN_USO = "Ese usuario ya está en uso. Elegí otro.";

// Spanish errors returned by public.establecer_nombre_usuario.
const RPC_USUARIO_OCUPADO = "Ese usuario ya está en uso.";
const RPC_YA_TIENE_USUARIO = "Tu cuenta ya tiene un usuario.";
const RPC_SIN_PERFIL = "Primero completa tu perfil.";
const RPC_SIN_SESION = "Tu sesión ya no está activa.";

type Campos = CrearAccesoActionState["fieldErrors"];

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

function error(
	message: string,
	nombreUsuarioFijado: string | null,
	fieldErrors: Campos = {},
	nextStepHref: string | null = null,
): CrearAccesoActionState {
	return { status: "error", message, fieldErrors, nextStepHref, nombreUsuarioFijado };
}

async function leerNombreUsuario(supabase: SupabasePublicClient, userId: string) {
	const { data, error: lecturaError } = await supabase
		.schema("public")
		.from("usuarios")
		.select("nombre_usuario, nombre, apellido, email, debe_cambiar_contrasena")
		.eq("id", userId)
		.maybeSingle();

	if (lecturaError) {
		return { estado: "error" as const };
	}

	if (!data) {
		return { estado: "sin-perfil" as const };
	}

	return {
		estado: "ok" as const,
		nombreUsuario: data.nombre_usuario,
		cambioPendiente: data.debe_cambiar_contrasena === true,
		// S7: nombre, apellido and email still to fill in after this step.
		datosPendientes: !data.nombre || !data.apellido || !data.email,
	};
}

function respuestaRpc(data: unknown): { ok: boolean; error: string | null } {
	if (typeof data !== "object" || data === null) {
		return { ok: false, error: null };
	}

	const { ok, error: mensaje } = data as { ok?: unknown; error?: unknown };
	return { ok: ok === true, error: typeof mensaje === "string" ? mensaje : null };
}

function validarCredenciales(formData: FormData, nombreUsuarioFijado: string | null) {
	const fieldErrors: Campos = {};
	let nombreUsuarioNuevo: string | null = null;
	if (!nombreUsuarioFijado) {
		const parsedNombre = nombreUsuarioSchema.safeParse(texto(formData, 'nombreUsuario'));
		if (parsedNombre.success) nombreUsuarioNuevo = parsedNombre.data;
		else fieldErrors.nombreUsuario = [parsedNombre.error.issues[0]?.message ?? NOMBRE_USUARIO_FORMATO_MENSAJE];
	}
	const parsedPassword = nuevaContrasenaSchema.safeParse({
		password: texto(formData, 'password'),
		confirmarPassword: texto(formData, 'confirmarPassword'),
	});
	if (!parsedPassword.success) Object.assign(fieldErrors, parsedPassword.error.flatten().fieldErrors);
	if (!parsedPassword.success || Object.keys(fieldErrors).length) return { ok: false as const, fieldErrors };
	return { ok: true as const, nombreUsuarioNuevo, password: parsedPassword.data.password };
}

// Redirigir desde el servidor: al borrar la cookie, la página actual se vuelve a dibujar y perdería el mensaje.
function irAlIngreso(destino: unknown): never {
	redirect(conAviso(rutaAlta('/auth', destino), 'acceso-creado'));
}

async function crearAccesoRestringido(alta: Extract<Awaited<ReturnType<typeof leerAlta>>, { estado: 'ok' }>, formData: FormData) {
	const destino = formData.get('redirect');
	if (alta.datosPendientes) return error('Primero completá tu perfil.', null, {}, rutaAlta('/auth/completar-perfil', destino));

	const datos = validarCredenciales(formData, null);
	if (!datos.ok) return error(REVISAR_DATOS, null, datos.fieldErrors);
	if (!datos.nombreUsuarioNuevo) return error(REVISAR_DATOS, null);
	if ((await contrasenaFiltrada(datos.password)) === true) {
		return error(REVISAR_DATOS, null, { password: [CONTRASENA_FILTRADA] });
	}

	const resultado = await alta.finalizar(datos.nombreUsuarioNuevo, datos.password);
	if (resultado.estado === 'inicio-sin-confirmar') return error('No pudimos iniciar el alta. Intentá de nuevo.', null);
	if (resultado.estado === 'otra-solicitud') {
		return error('Hay otra solicitud de alta. Si ya creaste tu acceso, continuá para ingresar. Si no reconocés la solicitud o no termina, contactá a soporte.',
			null, {}, rutaAlta('/auth', destino));
	}
	if (resultado.estado === 'conciliar' || resultado.estado === 'ocupada') {
		return { ...error(ALTA_SIN_CONFIRMAR, null), consultarEstado: true as const };
	}
	if (resultado.estado === 'usuario-tomado') {
		return error(REVISAR_DATOS, null, { nombreUsuario: [USUARIO_EN_USO] });
	}
	if (resultado.estado === 'usuario-sin-revisar') return error('No pudimos revisar ese usuario. Intentá de nuevo.', null);
	if (resultado.estado === 'contrasena') {
		return resultado.codigo === 'weak_password'
			? error(REVISAR_DATOS, null, { password: [CONTRASENA_NO_CUMPLE_REQUISITOS] })
			: error('No pudimos guardar tu contraseña. Intentá de nuevo.', null);
	}
	const { usuario } = resultado;
	// Incluso si Auth ya tenía esa contraseña, un reintento necesita un código nuevo.
	await borrarCookieAlta();
	if (usuario.error || !usuario.data?.nombre_usuario) {
		const tomado = usuario.error?.code === '23505' && usuario.error.message.includes('usuarios_nombre_usuario_key');
		redirect(conAviso(rutaAlta('/auth/celular', destino), tomado ? 'usuario-tomado' : 'usuario-pendiente'));
	}
	irAlIngreso(destino);
}

export async function crearAcceso(
	_previousState: CrearAccesoActionState,
	formData: FormData,
): Promise<CrearAccesoActionState & { consultarEstado?: true }> {
	const redirect = texto(formData, "redirect");
	const alta = await leerAlta();
	if (alta.estado === 'ok') return crearAccesoRestringido(alta, formData);
	if (alta.estado === 'completa') {
		await borrarCookieAlta();
		irAlIngreso(redirect);
	}
	if (alta.estado !== 'sin-sesion') {
		return alta.estado === 'suspendida' ? error('Tu cuenta está suspendida.', null)
			: error(SESION_VENCIDA, null, {}, rutaAlta('/auth/celular', redirect));
	}
	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return error("Crear tu acceso no está disponible en este entorno.", null);
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		return error(SESION_VENCIDA, null);
	}

	// Setting a password needs an SMS code verified in the last 10 minutes.
	if (!(await sesionTieneCodigoReciente(supabase))) {
		return error("Por seguridad, pedí un código nuevo para crear tu acceso.", null);
	}

	const perfil = await leerNombreUsuario(supabase, user.id);

	if (perfil.estado === "error") {
		return error("No pudimos revisar tu cuenta en este momento. Intentá de nuevo en un rato.", null);
	}

	if (perfil.estado === "sin-perfil") {
		return error(
			"Primero completá tu perfil.",
			null,
			{},
			buildAuthPath("/auth/completar-perfil", redirect || undefined),
		);
	}

	let nombreUsuarioFijado = perfil.nombreUsuario;
	const datos = validarCredenciales(formData, nombreUsuarioFijado);
	if (!datos.ok) return error(REVISAR_DATOS, nombreUsuarioFijado, datos.fieldErrors);
	const { nombreUsuarioNuevo, password } = datos;

	// S4: checked before fixing the username, so a rejected password changes
	// nothing. null (check unavailable) lets it through; it is already logged.
	if ((await contrasenaFiltrada(password)) === true) {
		return error(REVISAR_DATOS, nombreUsuarioFijado, { password: [CONTRASENA_FILTRADA] });
	}

	const { error: updateError } = await supabase.auth.updateUser({
		password,
	});

	// same_password es un reintento cuando falta fijar el usuario o limpiar la marca.
	const reintento = updateError?.code === "same_password" && (!!nombreUsuarioNuevo || perfil.cambioPendiente);
	if (updateError && !reintento) {
		if (updateError.code === "same_password") {
			return error(MISMA_CONTRASENA, nombreUsuarioFijado, { password: [MISMA_CONTRASENA] });
		}

		if (updateError.code === "weak_password") {
			return error(REVISAR_DATOS, nombreUsuarioFijado, {
				password: [CONTRASENA_NO_CUMPLE_REQUISITOS],
			});
		}

		return error(
			nombreUsuarioFijado ? "Tu usuario quedó guardado, pero no pudimos guardar tu contraseña. Intentá de nuevo."
				: "No pudimos guardar tu contraseña. Intentá de nuevo.",
			nombreUsuarioFijado,
		);
	}

	// La marca va antes del usuario: sin ella no se informa éxito.
	if (!(await marcarContrasenaActualizada(user.id)).ok) {
		console.error("[crearAcceso] marcar_contrasena_actualizada falló");
		return error(MARCA_PENDIENTE, nombreUsuarioFijado);
	}

	if (nombreUsuarioNuevo) {
		const { data, error: rpcError } = await supabase.schema('public').rpc("establecer_nombre_usuario", {
			p_nombre_usuario: nombreUsuarioNuevo,
		});
		const resultado = respuestaRpc(data);

		if (rpcError) {
			return error(
				"No pudimos guardar tu usuario en este momento. Intentá de nuevo en un rato.",
				null,
			);
		}

		if (resultado.ok) {
			nombreUsuarioFijado = nombreUsuarioNuevo;
		} else if (resultado.error === RPC_USUARIO_OCUPADO) {
			return error(REVISAR_DATOS, null, {
				nombreUsuario: ["Ese usuario ya está en uso. Elegí otro."],
			});
		} else if (resultado.error === NOMBRE_USUARIO_FORMATO_MENSAJE) {
			return error(REVISAR_DATOS, null, { nombreUsuario: [NOMBRE_USUARIO_FORMATO_MENSAJE] });
		} else if (resultado.error === RPC_YA_TIENE_USUARIO) {
			// A concurrent submit set it first: keep that one and continue with the password.
			const actual = await leerNombreUsuario(supabase, user.id);
			if (actual.estado !== 'ok' || !actual.nombreUsuario) {
				return error("No pudimos confirmar tu usuario. Intentá de nuevo.", null);
			}
			nombreUsuarioFijado = actual.nombreUsuario;
		} else if (resultado.error === RPC_SIN_PERFIL) {
			return error(
				"Primero completá tu perfil.",
				null,
				{},
				buildAuthPath("/auth/completar-perfil", redirect || undefined),
			);
		} else if (resultado.error === RPC_SIN_SESION) {
			return error(SESION_VENCIDA, null);
		} else {
			return error(
				"No pudimos guardar tu usuario en este momento. Intentá de nuevo en un rato.",
				null,
			);
		}
	}

	return {
		status: "success",
		message: "Listo, ya podés entrar con tu usuario y contraseña.",
		fieldErrors: {},
		nextStepHref: perfil.datosPendientes
			? buildAuthPath("/auth/completar-datos", redirect || undefined)
			: resolveAuthRedirect(redirect),
		nombreUsuarioFijado,
	};
}
