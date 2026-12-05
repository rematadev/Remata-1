/**
 * Interpreta la respuesta { ok, error? } de proponer_entrega / confirmar_entrega.
 * Los errores de negocio ya vienen en español para el usuario; los técnicos
 * (permisos, red, forma inesperada) se reemplazan por un mensaje genérico.
 */
export function interpretarRespuestaEntrega(
  data: unknown,
  error: { message: string } | null,
  mensajeGenerico: string,
): { ok: true } | { ok: false; message: string } {
  if (error || typeof data !== 'object' || data === null || !('ok' in data)) {
    return { ok: false, message: mensajeGenerico };
  }

  if (data.ok === true) return { ok: true };

  const mensaje = 'error' in data && typeof data.error === 'string' && data.error ? data.error : mensajeGenerico;
  return { ok: false, message: mensaje };
}
