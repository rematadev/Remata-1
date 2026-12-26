import { describe, expect, it } from 'vitest';
import { crearPagosBase, type ClientePagos } from './base';
import { esNovedad } from './novedades';

const fila = (id: string, mas: object) => ({
  id, live_reserva_id: null, orden_id: null, producto_id: 'pr', monto: 420, moneda: 'BOB', proveedor: 'simulado',
  estado: 'devuelto', vence_en: '2026-12-26T10:15:00Z', pagado_en: '2026-12-26T10:10:00Z', ...mas,
});

function base(filas: Record<string, object[]>, errores: Record<string, string> = {}) {
  const from = (tabla: string) => {
    const consulta: Record<string, unknown> = {};
    const seguir = () => consulta;
    return Object.assign(consulta, {
      select: seguir, eq: seguir, in: seguir, order: seguir, limit: seguir,
      then: (ok: (r: unknown) => unknown) =>
        ok({ data: filas[tabla] ?? [], error: errores[tabla] ? { message: errores[tabla] } : null }),
    });
  };
  return crearPagosBase({ from } as unknown as ClientePagos, 'yo');
}

describe('novedades de pago en el live', () => {
  it('avisa un pago tardío, pero no una compra devuelta por un reclamo', async () => {
    const pagos = await base({
      pagos: [
        fila('subasta', { orden_id: 'o1' }),
        fila('live', { live_reserva_id: 'r2', estado: 'a_devolver' }),
        fila('tarde', { live_reserva_id: 'r3', estado: 'a_devolver' }),
      ],
      ordenes: [{ id: 'o2', live_reserva_id: 'r2' }],
      resoluciones: [{ orden_id: 'o1' }, { orden_id: 'o2' }],
    }).listar();
    expect(pagos.filter(esNovedad).map((p) => p.id)).toEqual(['tarde']);
  });

  it('si no se sabe por qué se devolvió, no afirma que llegó tarde', async () => {
    const pagos = base({ pagos: [fila('p', { orden_id: 'o1' })] }, { resoluciones: 'sin conexión' });
    await expect(pagos.listar()).rejects.toThrow('sin conexión');
  });
});
