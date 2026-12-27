import 'server-only';

export type Credenciales = { sid: string; token: string; desde: string };

export type Envio =
  | { resultado: 'enviado' }
  | { resultado: 'reintentar' | 'rechazado'; codigo: string }
  | { resultado: 'credenciales' };

const ESPERA_MS = 3_000;
// Celular de Bolivia, con o sin "+".
const BOLIVIANO = /^\+?(591[67]\d{7})$/;

export function credencialesTwilio(): Credenciales | null {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_PHONE_NUMBER: desde } = process.env;
  return sid && token && desde ? { sid, token, desde } : null;
}

export async function enviarSms({ sid, token, desde }: Credenciales, telefono: string, texto: string): Promise<Envio> {
  const numero = BOLIVIANO.exec(telefono)?.[1];
  if (!numero) return { resultado: 'rechazado', codigo: 'numero_no_boliviano' };

  try {
    const respuesta = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` },
      body: new URLSearchParams({ To: `+${numero}`, From: desde, Body: texto }),
      signal: AbortSignal.timeout(ESPERA_MS),
      cache: 'no-store',
    });
    const { status } = respuesta;
    if (respuesta.ok) return { resultado: 'enviado' };
    if (status === 401 || status === 403) return { resultado: 'credenciales' };
    // Del cuerpo solo se usa el código numérico: el mensaje repite el número.
    const cuerpo = (await respuesta.json().catch(() => null)) as { code?: unknown } | null;
    const codigo = String(typeof cuerpo?.code === 'number' ? cuerpo.code : status);
    const pasajero = status === 429 || status < 400 || status >= 500;
    return { resultado: pasajero ? 'reintentar' : 'rechazado', codigo };
  } catch {
    return { resultado: 'reintentar', codigo: 'red' };
  }
}
