import { describe, expect, it, vi } from 'vitest';
import { crearCompra } from './compra';
import type { Reserva, Respuesta } from './types';

const reserva = { id: 'r1', liveProductoId: 'lp1', estado: 'abierta' } as Reserva;
const item = { id: 'lp1', precio: 650 };

function fuente(reservar: () => Promise<Respuesta>, abiertas: Reserva[] = []) {
  return { reservar: vi.fn(reservar), reservas: vi.fn(async () => abiertas) };
}
const fallo = (codigo: string, extra: object = {}): Respuesta => ({ ok: false, codigo, error: `msg ${codigo}`, ...extra });

describe('comprar', () => {
  it('manda el precio que vio y devuelve la reserva ganada', async () => {
    const f = fuente(async () => ({ ok: true, reservaId: 'r1', venceEn: '2030-01-01T00:00:00Z' }));
    expect(await crearCompra(f)(item)).toEqual({ tipo: 'ganado', reservaId: 'r1', venceEn: '2030-01-01T00:00:00Z' });
    expect(f.reservar).toHaveBeenCalledWith('lp1', 650);
  });

  it('con PRECIO_CAMBIO devuelve el precio nuevo y no reintenta', async () => {
    const f = fuente(async () => fallo('PRECIO_CAMBIO', { precio: 700 }));
    expect(await crearCompra(f)(item)).toEqual({ tipo: 'precio', precio: 700, mensaje: 'msg PRECIO_CAMBIO' });
    expect(f.reservar).toHaveBeenCalledTimes(1);
  });

  it.each(['SUBASTA_TERMINADA', 'RESERVA_VENCIDA_PREVIA'])('con %s marca el producto no disponible', async (codigo) => {
    const f = fuente(async () => fallo(codigo));
    expect(await crearCompra(f)(item)).toEqual({ tipo: 'no_disponible', codigo, mensaje: `msg ${codigo}` });
  });

  it('distingue el bloqueo del moderador sin consultar ni cambiar sus reservas', async () => {
    const f = fuente(async () => fallo('MODERADOR_NO_PUEDE_COMPRAR'), [reserva]);
    expect(await crearCompra(f)(item)).toEqual({ tipo: 'moderador', mensaje: 'msg MODERADOR_NO_PUEDE_COMPRAR' });
    expect(f.reservar).toHaveBeenCalledExactlyOnceWith('lp1', 650);
    expect(f.reservas).not.toHaveBeenCalled();
  });

  it('un doble toque hace una sola llamada', async () => {
    let soltar!: (r: Respuesta) => void;
    const f = fuente(() => new Promise<Respuesta>((r) => (soltar = r)));
    const comprar = crearCompra(f);
    const primera = comprar(item);
    expect(await comprar(item)).toEqual({ tipo: 'ignorado' });
    soltar(fallo('PRODUCTO_RESERVADO'));
    await primera;
    expect(f.reservar).toHaveBeenCalledTimes(1);
  });

  it('si la red falla pero la reserva quedó hecha, la reconoce', async () => {
    const f = fuente(async () => { throw new Error('red'); }, [reserva]);
    expect(await crearCompra(f)(item)).toMatchObject({ tipo: 'ganado', reservaId: 'r1' });
  });

  it('si la fuente informa un fallo sin código pero la reserva quedó hecha, la reconoce', async () => {
    const sinCodigo: Respuesta = { ok: false, codigo: null, error: 'sin respuesta' };
    expect(await crearCompra(fuente(async () => sinCodigo, [reserva]))(item)).toMatchObject({ tipo: 'ganado', reservaId: 'r1' });
    expect(await crearCompra(fuente(async () => sinCodigo))(item)).toEqual({ tipo: 'error', mensaje: 'sin respuesta' });
  });

  it('si la respuesta no llega, libera el botón y permite reintentar', async () => {
    vi.useFakeTimers();
    const f = fuente(() => new Promise<Respuesta>(() => {}));
    const comprar = crearCompra(f, { limiteMs: 1000 });
    const primera = comprar(item);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await primera).toMatchObject({ tipo: 'error' });
    const segunda = comprar(item);
    await vi.advanceTimersByTimeAsync(1000);
    await segunda;
    expect(f.reservar).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('si el reintento dice reservado y la reserva es mía, es un triunfo', async () => {
    const f = fuente(async () => fallo('PRODUCTO_RESERVADO'), [reserva]);
    expect(await crearCompra(f)(item)).toMatchObject({ tipo: 'ganado', reservaId: 'r1' });
  });
});
