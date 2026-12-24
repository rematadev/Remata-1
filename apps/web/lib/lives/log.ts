import { LiveVideoError } from './video/types';

// SQLSTATE de Postgres o código de PostgREST.
export const CODIGO_DB = /^(PGRST\d{3}|[0-9A-Z]{5})$/;

/** Los mensajes ajenos pueden traer valores de AWS o datos personales: solo se registran nombre y código. */
export function registrarError(contexto: string, error: unknown) {
  const codigo = (error as { code?: unknown } | null | undefined)?.code;
  const detalle = error instanceof LiveVideoError ? error.message
    : [error instanceof Error ? error.name : 'Error', typeof codigo === 'string' && CODIGO_DB.test(codigo) ? codigo : '']
      .filter(Boolean).join(' ');
  console.error(`[lives] ${contexto}:`, detalle);
}
