import type { Route } from 'next';

export type Nivel = 'moderador' | 'pagos' | 'dueno';
export const NOMBRE_NIVEL: Record<Nivel, string> = {
  moderador: 'Moderador de Remata', pagos: 'Pagos y soporte', dueno: 'Dueño',
};

export type SeccionId =
  | 'inicio' | 'denuncias' | 'cuentas' | 'apelaciones' | 'publicaciones' | 'tags' | 'cierres' | 'pagos' | 'identidades' | 'equipo' | 'historial';
export type Seccion = {
  id: SeccionId; href: Route; titulo: string; detalle: string;
  /** Quién entra además del Dueño, que entra a todo. */
  niveles: Nivel[];
  publicada: boolean;
};

const TODOS: Nivel[] = ['moderador', 'pagos'];
const seccion = (id: SeccionId, href: string, titulo: string, niveles: Nivel[], detalle: string, publicada = true): Seccion =>
  ({ id, href: href as Route, titulo, niveles, detalle, publicada });

export const SECCIONES: Seccion[] = [
  seccion('inicio', '/admin', 'Inicio', TODOS, ''),
  seccion('denuncias', '/admin/denuncias', 'Denuncias', ['moderador'], 'Decidir sobre lo que denunció la gente.'),
  seccion('cuentas', '/admin/cuentas', 'Cuentas', TODOS, 'Buscar cuentas y ver su estado.'),
  seccion('apelaciones', '/admin/apelaciones', 'Apelaciones', ['moderador'], 'Responder a quien pide revisar una decisión.'),
  seccion('publicaciones', '/admin/publicaciones', 'Publicaciones', ['moderador'], 'Buscar y moderar subastas.'),
  seccion('tags', '/admin/tags', 'Tags de lives', ['moderador'], 'Quitar tags de los lives al aire.'),
  seccion('cierres', '/admin/cierres', 'Cierres con falla', ['moderador'], 'Subastas que no se pudieron cerrar.'),
  seccion('pagos', '/admin/pagos', 'Pagos', ['pagos'], 'Reclamos, devoluciones y QR.'),
  seccion('identidades', '/admin/verificaciones', 'Identidades', ['pagos'], 'Pedidos de verificación.'),
  seccion('equipo', '/admin/equipo', 'Equipo', [], 'Quién entra al panel y qué puede hacer.'),
  seccion('historial', '/admin/historial', 'Historial', TODOS, 'Lo que hizo el equipo.'),
];

export function puede(niveles: Nivel[], id: SeccionId) {
  return niveles.includes('dueno') || SECCIONES.find((s) => s.id === id)!.niveles.some((n) => niveles.includes(n));
}

export const seccionesDe = (niveles: Nivel[]) => SECCIONES.filter((s) => s.publicada && puede(niveles, s.id));

export const nombresDeNiveles = (niveles: Nivel[]) => niveles.map((n) => NOMBRE_NIVEL[n]).join(' y ');

/** En el celular el título ya está en la barra del panel. */
export const TITULO_PAGINA = 'sr-only text-2xl font-bold lg:not-sr-only';
