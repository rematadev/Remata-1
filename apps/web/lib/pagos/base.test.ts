import { describe, expect, it, vi } from 'vitest';
import { crearPagosBase, type ClientePagos } from './base';

const FILA = {
  id: 'p1', live_reserva_id: 'r1', orden_id: null, producto_id: 'pr1', monto: '350.00', moneda: 'BOB',
  proveedor: 'simulado', estado: 'pendiente', vence_en: '2026-12-26T10:15:00Z', pagado_en: null,
};

function cliente(respuestas: Record<string, unknown> = {}, filas: object[] = [FILA]) {
  const consultas: { columnas?: string; filtros: [string, unknown][] } = { filtros: [] };
  const rpc = vi.fn(async (nombre: string) => ({ data: respuestas[nombre] ?? null, error: nombre in respuestas ? null : { message: 'no existe' } }));
  const consulta: Record<string, unknown> = {};
  Object.assign(consulta, {
    select: (columnas: string) => ((consultas.columnas = columnas), consulta),
    eq: (c: string, v: unknown) => (consultas.filtros.push([c, v]), consulta),
    in: () => consulta, order: () => consulta, limit: () => consulta,
    then: (ok: (r: unknown) => unknown) => ok({ data: filas, error: null }),
  });
  return { consultas, rpc, base: { rpc, from: () => consulta } as unknown as ClientePagos };
}

describe('pagos contra la base', () => {
  it('sin respuesta de pagos_activos se consideran apagados', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await crearPagosBase(cliente().base, 'yo').activos()).toBe(false);
    expect(await crearPagosBase(cliente({ pagos_activos: true }).base, 'yo').activos()).toBe(true);
  });

  it('pide el QR de una reserva o de una orden y conserva el código de error', async () => {
    const c = cliente({
      crear_pago_reserva: { ok: true, pago_id: 'p1', estado: 'pendiente', monto: 350, moneda: 'BOB', contenido_qr: 'QR', vence_en: 'x' },
      crear_pago_orden: { ok: false, codigo: 'ORDEN_NO_PAGABLE', error: 'Esta orden no está para pagar.' },
    });
    const pagos = crearPagosBase(c.base, 'yo');
    expect(await pagos.crear({ reservaId: 'r1' })).toEqual({ ok: true, cobro: { pagoId: 'p1', monto: 350, moneda: 'BOB', contenidoQr: 'QR', venceEn: 'x' } });
    expect(c.rpc).toHaveBeenLastCalledWith('crear_pago_reserva', { p_reserva_id: 'r1' });
    expect(await pagos.crear({ ordenId: 'o1' })).toEqual({ ok: false, codigo: 'ORDEN_NO_PAGABLE', error: 'Esta orden no está para pagar.' });
    expect(c.rpc).toHaveBeenLastCalledWith('crear_pago_orden', { p_orden_id: 'o1' });
  });

  it('lee los pagos propios listando columnas, sin el QR ni la referencia', async () => {
    const c = cliente();
    const [pago] = await crearPagosBase(c.base, 'yo').listar({ reservaId: 'r1' });
    expect(pago).toMatchObject({ id: 'p1', reservaId: 'r1', monto: 350, proveedor: 'simulado', estado: 'pendiente' });
    expect(c.consultas.columnas).not.toMatch(/\*|contenido_qr|referencia/);
    expect(c.consultas.filtros).toEqual([['comprador_id', 'yo'], ['live_reserva_id', 'r1']]);
  });

  it('solo el proveedor simulado permite simular el pago', async () => {
    const c = cliente({ simular_pago: { ok: true, estado: 'pagado' } });
    const pagos = crearPagosBase(c.base, 'yo');
    expect(pagos.simulador('otro')).toBeNull();
    expect(await pagos.simulador('simulado')!('p1')).toEqual({ ok: true });
    expect(c.rpc).toHaveBeenLastCalledWith('simular_pago', { p_pago_id: 'p1' });
  });
});
