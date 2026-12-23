import { LiveVideoError } from './video/types';

/** Los mensajes ajenos pueden traer valores de AWS: de ellos solo se registra el nombre. */
export function registrarError(contexto: string, error: unknown) {
  const detalle = error instanceof LiveVideoError ? error.message
    : error instanceof Error ? error.name : 'Error';
  console.error(`[lives] ${contexto}:`, detalle);
}
