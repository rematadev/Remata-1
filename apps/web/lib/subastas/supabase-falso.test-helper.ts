import { vi } from 'vitest';

export type Fila = Record<string, unknown>;

/** Cliente falso de Supabase: filtra las filas de cada tabla por eq/in/not-null. */
export function crearSupabaseFalso(tablas: Record<string, Fila[]>, rpc = vi.fn()) {
  const from = vi.fn((tabla: string) => {
    const filtros: ((fila: Fila) => boolean)[] = [];
    const filas = () => (tablas[tabla] ?? []).filter((f) => filtros.every((cumple) => cumple(f)));
    const uno = () => Promise.resolve({ data: filas()[0] ?? null, error: null });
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
      limit: () => builder,
      gt: () => builder,
      single: uno,
      maybeSingle: uno,
      then: (resolve: (r: { data: Fila[]; error: null }) => unknown) =>
        Promise.resolve({ data: filas(), error: null }).then(resolve),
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
