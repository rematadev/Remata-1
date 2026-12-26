import { afterEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ cliente: null as object | null }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => db.cliente }));

import { getDevoluciones, pagosActivos } from './queries';

function tablas(filas: Record<string, object[]>, columnas: string[] = []) {
  return {
    rpc: async () => ({ data: true, error: null }),
    from: (tabla: string) => {
      const consulta: Record<string, unknown> = {};
      Object.assign(consulta, {
        select: (c: string) => (columnas.push(c), consulta),
        eq: () => consulta, in: () => consulta, order: () => consulta, limit: () => consulta,
        then: (ok: (r: unknown) => unknown) => ok({ data: filas[tabla], error: null }),
      });
      return consulta;
    },
  };
}

afterEach(() => { db.cliente = null; });

describe('consultas de pagos en el servidor', () => {
  it('sin base no hay pagos ni devoluciones', async () => {
    expect(await pagosActivos()).toBe(false);
    expect(await getDevoluciones('yo')).toEqual([]);
  });

  it('arma las devoluciones con el título, aunque el producto ya no sea visible', async () => {
    const columnas: string[] = [];
    db.cliente = tablas({
      pagos: [
        { id: 'p1', producto_id: 'a', monto: '350.00', moneda: 'BOB', estado: 'a_devolver' },
        { id: 'p2', producto_id: 'b', monto: 80, moneda: 'BOB', estado: 'devuelto' },
      ],
      productos: [{ id: 'a', titulo: 'Mesa' }],
    }, columnas);
    expect(await pagosActivos()).toBe(true);
    expect((await getDevoluciones('yo')).map((d) => [d.titulo, d.monto, d.estado])).toEqual([
      ['Mesa', 350, 'a_devolver'], ['tu compra', 80, 'devuelto'],
    ]);
    expect(columnas.join()).not.toMatch(/\*|contenido_qr|referencia/);
  });

  it('separa las compras devueltas por Remata de los pagos tardíos', async () => {
    const fila = { producto_id: 'a', monto: 1, moneda: 'BOB', estado: 'a_devolver' };
    db.cliente = tablas({
      pagos: [
        { ...fila, id: 'p1', orden_id: 'o1', live_reserva_id: null },
        { ...fila, id: 'p2', orden_id: null, live_reserva_id: 'r2' },
        { ...fila, id: 'p3', orden_id: null, live_reserva_id: 'r3' },
      ],
      ordenes: [{ id: 'o2', live_reserva_id: 'r2' }],
      resoluciones: [{ orden_id: 'o1' }, { orden_id: 'o2' }],
      productos: [],
    });
    expect((await getDevoluciones('yo')).map((d) => d.compraDevuelta)).toEqual([true, true, false]);
  });
});
