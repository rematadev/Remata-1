import type { Route } from 'next';

export type TipoDenuncia = 'subasta' | 'live' | 'mensaje' | 'cuenta';
export const TIPOS: TipoDenuncia[] = ['subasta', 'live', 'mensaje', 'cuenta'];

/** «esta publicación», «este live»… */
export const ESTO: Record<TipoDenuncia, string> = {
  subasta: 'esta publicación', live: 'este live', mensaje: 'este mensaje', cuenta: 'esta cuenta',
};

type Motivo = { clave: string; titulo: string; detalle?: string };
const OTRO: Motivo = { clave: 'otro', titulo: 'Otra cosa' };
const FUERA: Motivo = { clave: 'pago_fuera', titulo: 'Pide pagar por fuera de Remata' };

/** Las claves son las que acepta la base (`moderacion.motivos_denuncia`). */
export const MOTIVOS: Record<TipoDenuncia, Motivo[]> = {
  subasta: [
    { clave: 'prohibido', titulo: 'Es un artículo prohibido', detalle: 'Armas, remedios, animales u otros' },
    { clave: 'falso', titulo: 'Es falso o engaña', detalle: 'Copia, fotos ajenas o datos que no son' },
    FUERA, { clave: 'ofensivo', titulo: 'Es ofensivo o sexual' }, OTRO,
  ],
  live: [
    { clave: 'prohibido', titulo: 'Vende algo prohibido' }, { clave: 'falso', titulo: 'Engaña a quienes compran' },
    FUERA, { clave: 'ofensivo', titulo: 'Violencia, insultos o contenido sexual' }, OTRO,
  ],
  mensaje: [
    { clave: 'insultos', titulo: 'Insultos o amenazas' }, { clave: 'pago_fuera', titulo: 'Estafa o venta por fuera de Remata' },
    { clave: 'datos_ajenos', titulo: 'Muestra datos de otra persona', detalle: 'Celular, dirección o carnet' },
    { clave: 'repetido', titulo: 'Repite lo mismo todo el tiempo' }, OTRO,
  ],
  cuenta: [
    { clave: 'suplanta', titulo: 'Se hace pasar por otra persona o marca' }, { clave: 'estafa', titulo: 'Estafa a quienes compran' },
    { clave: 'ofensivo', titulo: 'Nombre, foto o textos ofensivos' }, OTRO,
  ],
};

export const nombreMotivo = (tipo: TipoDenuncia, clave: string) =>
  MOTIVOS[tipo].find((m) => m.clave === clave)?.titulo ?? clave.replaceAll('_', ' ');

/** `resolucion`: la decisión que las cerró; sin ella, las pendientes de esa cosa. */
export function rutaDenuncias(resueltas: boolean, abierta?: { tipo: TipoDenuncia; id: string; resolucion?: string | null }) {
  const p = new URLSearchParams({
    ...(resueltas && { ver: 'resueltas' }),
    ...(abierta && { tipo: abierta.tipo, id: abierta.id, ...(abierta.resolucion && { r: abierta.resolucion }) }),
  });
  return `/admin/denuncias${p.size ? `?${p}` : ''}` as Route;
}
