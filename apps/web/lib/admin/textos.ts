export const ACCIONES: Record<string, string> = {
  en_revision: 'Puso en revisión', reactivar: 'Reactivó una cuenta', baneada: 'Baneó una cuenta',
  apelacion_mantenida: 'Mantuvo una decisión apelada', denuncias_descartadas: 'Descartó denuncias',
  subasta_ocultada: 'Ocultó una subasta', subasta_restaurada: 'Restauró una subasta', subasta_cancelada: 'Canceló una subasta',
  live_cortado: 'Cortó un live', producto_sacado: 'Sacó un producto de un live', mensaje_ocultado: 'Ocultó un mensaje',
  tag_quitado: 'Quitó un tag de un live',
  equipo_sumado: 'Sumó al equipo', equipo_cambiado: 'Cambió el nivel', equipo_quitado: 'Quitó del equipo',
  devuelto: 'Devolvió un pago', cancelacion: 'Canceló un pago',
  resuelto_vendedor: 'Resolvió a favor de quien vende', resuelto_comprador: 'Resolvió a favor de quien compra',
  pagar_vendedor: 'Resolvió a favor de quien vende', devolver_comprador: 'Resolvió a favor de quien compra',
  qr_aprobado: 'Aprobó un QR', qr_rechazado: 'Rechazó un QR', qr_baja: 'Dio de baja un QR',
  verificacion_aprobada: 'Aprobó una identidad', verificacion_rechazada: 'Rechazó una identidad', verificacion_quitada: 'Quitó una verificación',
  reiniciar: 'Reinició su subasta frenada', archivar: 'Archivó su subasta frenada',
};
export const nombreAccion = (a: string) => ACCIONES[a] ?? a.replaceAll('_', ' ');

const dia = (texto: string) => (/^\d{4}-\d{2}-\d{2}$/.test(texto) ? Date.parse(`${texto}T00:00:00-04:00`) : NaN);

/** Días de La Paz a instantes; «hasta» incluye todo ese día. */
export function rangoLaPaz(desde: string, hasta: string) {
  const a = dia(desde);
  const b = dia(hasta);
  return {
    p_desde: Number.isNaN(a) ? null : new Date(a).toISOString(),
    p_hasta: Number.isNaN(b) ? null : new Date(b + 86_400_000).toISOString(),
  };
}

export const fechaCorta = (iso: string) => new Date(iso).toLocaleString('es-BO', {
  timeZone: 'America/La_Paz', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
