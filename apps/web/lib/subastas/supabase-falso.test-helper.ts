import { vi } from 'vitest';

export type Fila = Record<string, unknown>;

/** Cliente falso de Supabase: filtra por eq/in/not-null/gt y corta por limit; `fallan` simula errores de lectura. */
export function crearSupabaseFalso(tablas: Record<string, Fila[]>, rpc = vi.fn(), fallan: string[] = []) {
  const from = vi.fn((tabla: string) => {
    const filtros: ((fila: Fila) => boolean)[] = [];
    let maximo: number | undefined;
    const filas = () => (tablas[tabla] ?? []).filter((f) => filtros.every((cumple) => cumple(f))).slice(0, maximo);
    const error = fallan.includes(tabla) ? { code: 'XX000', message: `fallo interno en ${tabla}` } : null;
    const uno = () => Promise.resolve({ data: error ? null : filas()[0] ?? null, error });
    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filtros.push((f) => f[col] === val);
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        filtros.push((f) => vals.includes(f[col]));
        return builder;
      },
      not: (col: string) => {
        filtros.push((f) => f[col] !== null && f[col] !== undefined);
        return builder;
      },
      is: (col: string) => {
        filtros.push((f) => f[col] === null || f[col] === undefined);
        return builder;
      },
      order: () => builder,
      limit: (n: number) => {
        maximo = n;
        return builder;
      },
      gt: (col: string, val: string) => {
        filtros.push((f) => String(f[col]) > val);
        return builder;
      },
      single: uno,
      maybeSingle: uno,
      then: (resolve: (r: { data: Fila[] | null; error: typeof error }) => unknown) =>
        Promise.resolve({ data: error ? null : filas(), error }).then(resolve),
    };
    return builder;
  });
  return { from, rpc };
}

export const FILA_SUBASTA: Fila = {
  id: 'sub-1', producto_id: 'prod-1', vendedor_id: 'vend-1', estado: 'activa', precio_actual: 100,
  incremento_minimo: 10, moneda: 'BOB', total_pujas: 1, inicia_en: '2026-01-01T00:00:00Z',
  finaliza_en: '2099-01-01T00:00:00Z', ganador_id: null, precio_reserva: null, finalizada_real_en: null,
};

export const FILA_PRODUCTO: Fila = {
  id: 'prod-1', titulo: 'Sofá', descripcion: 'Sofá gris', condicion: 'buen_estado', fotos: [],
  categoria_id: 'hogar', subcategoria_id: 'hogar-muebles', precio_base: 100, estado: 'en_subasta',
};

export const FILA_ORDEN_LIVE: Fila = {
  id: 'ord-live', subasta_id: null, live_reserva_id: 'res-1', producto_id: 'prod-1', vendedor_id: 'vend-1',
  comprador_id: 'comp-1', monto: 650, comision: 45.5, moneda: 'BOB', estado: 'pendiente_coordinacion',
  created_at: '2026-12-20T12:00:00Z', updated_at: '2026-12-20T12:00:00Z',
};

export const FILAS_PERFILES: Fila[] = [
  { id: 'vend-1', nombre_completo: 'Carlos Vera' },
  { id: 'comp-1', nombre_completo: 'María López' },
];
