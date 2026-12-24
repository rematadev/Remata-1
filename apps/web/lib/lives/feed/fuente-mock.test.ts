import { describe, expect, it, vi } from 'vitest';
import { MOCK_LIVE_CASA, MOCK_LIVE_ZAPAS } from '@/lib/mocks/lives';
import { crearFuenteMock } from './fuente-mock';

function memoria() {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
}

describe('fuente de muestra', () => {
  it('pone primero el live pedido', async () => {
    const fuente = crearFuenteMock({ almacen: memoria() });
    expect((await fuente.listar(MOCK_LIVE_ZAPAS))[0]!.id).toBe(MOCK_LIVE_ZAPAS);
    expect(await fuente.listar()).toHaveLength(3);
  });

  it('reserva por 15 minutos, sobrevive a la recarga y al fin del live, y vence', async () => {
    let ahora = 1_000_000;
    const almacen = memoria();
    const fuente = crearFuenteMock({ almacen, ahora: () => ahora });
    expect(await fuente.reservar('sillon', 600)).toMatchObject({ ok: false, codigo: 'PRECIO_CAMBIO', precio: 650 });
    expect(await fuente.reservar('sillon', 650)).toMatchObject({ ok: true });
    expect(await fuente.reservar('sillon', 650)).toMatchObject({ ok: false, codigo: 'PRODUCTO_RESERVADO' });
    fuente.simular.finalizar(MOCK_LIVE_CASA);

    const recargada = crearFuenteMock({ almacen, ahora: () => ahora });
    expect(await recargada.reservas()).toMatchObject([{ estado: 'abierta', titulo: 'Sillón tapizado azul' }]);
    ahora += 900_001;
    await recargada.vencer();
    expect(await recargada.reservas()).toMatchObject([{ estado: 'vencida' }]);
    expect((await recargada.obtener(MOCK_LIVE_CASA))!.productos[0]!.estado).toBe('disponible');
  });

  it('no deja volver a reservar lo que liberé, ni liberar después de avisar el pago', async () => {
    vi.useFakeTimers();
    const fuente = crearFuenteMock({ almacen: memoria(), confirmarEnMs: 1000 });
    const primera = await fuente.reservar('sillon', 650);
    if (!primera.ok) throw new Error('sin reserva');
    await fuente.liberar(primera.reservaId!);
    expect(await fuente.reservar('sillon', 650)).toMatchObject({ ok: false, codigo: 'RESERVA_VENCIDA_PREVIA' });

    const otra = await fuente.reservar('lampara', 120);
    if (!otra.ok) throw new Error('sin reserva');
    await fuente.reportarPago(otra.reservaId!);
    expect(await fuente.liberar(otra.reservaId!)).toMatchObject({ ok: false, codigo: 'PAGO_YA_REPORTADO' });
    await vi.advanceTimersByTimeAsync(1000);
    expect((await fuente.reservas()).find((r) => r.id === otra.reservaId)!.estado).toBe('pagada');
    vi.useRealTimers();
  });
});
