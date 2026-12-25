import { describe, expect, it, vi } from 'vitest';
import { MOCK_LIVE_CASA, MOCK_LIVE_ZAPAS } from '@/lib/mocks/lives';
import { crearFuenteMock } from './fuente-mock';

function memoria() {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
}

describe('fuente de muestra', () => {
  it('rechaza con el código exacto lo próximo y lo quitado, sin crear reservas ni alterar el live', async () => {
    const fuente = crearFuenteMock({ ahora: () => 1_000_000 });
    const live = await fuente.obtener(MOCK_LIVE_CASA);
    expect(await fuente.reservar('mesa', 900)).toEqual({
      ok: false, codigo: 'PRODUCTO_PROXIMAMENTE', error: 'Este producto todavía no salió. Esperá a que aparezca en el live.', precio: undefined,
    });
    expect(await fuente.obtener(MOCK_LIVE_CASA)).toEqual(live);
    expect(await fuente.reservas()).toEqual([]);
    fuente.simular.quitarProducto('mesa');
    const sinMesa = await fuente.obtener(MOCK_LIVE_CASA);
    expect(sinMesa?.productos.some((p) => p.id === 'mesa')).toBe(false);
    expect(await fuente.reservar('mesa', 900)).toEqual({
      ok: false, codigo: 'PRODUCTO_QUITADO', error: 'Este producto ya no está en el live.', precio: undefined,
    });
    expect(await fuente.obtener(MOCK_LIVE_CASA)).toEqual(sinMesa);
    expect(await fuente.reservas()).toEqual([]);
  });

  it('pasa a los cinco segundos, conserva la reserva y al vencer vuelve al final de la cola', async () => {
    vi.useFakeTimers();
    try {
      const fuente = crearFuenteMock();
      const actual = () => fuente.obtener(MOCK_LIVE_CASA);
      const compra = await fuente.reservar('sillon', 650);
      expect(compra.ok).toBe(true);
      await vi.advanceTimersByTimeAsync(4999);
      expect((await actual())?.productoMostradoId).toBe('sillon');
      await vi.advanceTimersByTimeAsync(1);
      expect((await actual())?.productoMostradoId).toBe('mesa');
      expect((await actual())?.productos.find((p) => p.id === 'mesa')?.salioEn).not.toBeNull();
      expect(await fuente.reservas()).toMatchObject([{ liveProductoId: 'sillon', precio: 650, estado: 'abierta' }]);
      await vi.advanceTimersByTimeAsync(895_000);
      await fuente.vencer();
      expect(await fuente.reservas()).toMatchObject([{ liveProductoId: 'sillon', estado: 'vencida' }]);
      const productos = (await actual())!.productos;
      const sillon = productos.find((p) => p.id === 'sillon')!;
      expect(sillon).toMatchObject({ estado: 'disponible', salioEn: null, compradorNombre: null });
      expect(sillon.orden).toBe(Math.max(...productos.map((p) => p.orden ?? 0)));
      expect((await actual())?.productoMostradoId).toBe('mesa');
    } finally {
      vi.useRealTimers();
    }
  });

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

  it('reservar uno que ya salió no programa un cambio del producto mostrado', async () => {
    vi.useFakeTimers();
    try {
      const fuente = crearFuenteMock();
      expect(await fuente.reservar('lampara', 120)).toMatchObject({ ok: true });
      await vi.advanceTimersByTimeAsync(5000);
      expect((await fuente.obtener(MOCK_LIVE_CASA))?.productoMostradoId).toBe('sillon');
      expect(await fuente.reservas()).toMatchObject([{ liveProductoId: 'lampara', estado: 'abierta' }]);
    } finally {
      vi.useRealTimers();
    }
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
