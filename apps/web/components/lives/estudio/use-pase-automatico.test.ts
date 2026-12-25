import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePaseAutomatico } from './use-pase-automatico';
import type { EstadoLiveProducto } from '@/lib/supabase/types';

const reserva = '2030-01-01T00:15:00Z';
const base = { liveId: 'live' as string | null, id: 'a', estado: 'disponible' as EstadoLiveProducto, venceEn: null as string | null, activo: true, haySiguiente: true };
const reservada = { ...base, estado: 'reservado' as const, venceEn: reserva };
const avanzar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

function montar(inicial = base) {
  const pasar = vi.fn(() => true);
  return { pasar, ...renderHook((props) => usePaseAutomatico({ ...props, pasar }), { initialProps: inicial }) };
}

describe('pase automático del estudio', () => {
  it('espera cinco segundos desde la transición y pasa una sola vez con el producto de pantalla', () => {
    const { result, rerender, pasar } = montar();
    rerender(reservada);
    expect(result.current.pase).toMatchObject({ segundos: 5 });
    avanzar(4999);
    expect(pasar).not.toHaveBeenCalled();
    expect(result.current.pase).toMatchObject({ segundos: 1 });
    avanzar(1);
    avanzar(5000);
    expect(pasar).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('Pasar ya se consume una sola vez incluso cuando vuelve del segundo plano', () => {
    const { result, rerender, pasar } = montar();
    rerender(reservada);
    act(() => { result.current.pasarYa(); result.current.pasarYa(); });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    avanzar(5000);
    expect(pasar).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('retoma por el plazo vencido en una pestaña con el temporizador atrasado', () => {
    const { rerender, pasar } = montar();
    rerender(reservada);
    vi.setSystemTime(Date.now() + 9000);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    avanzar(5000);
    expect(pasar).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('Esperar no vuelve a abrir el pase de la misma reserva, pero sí el de una nueva', () => {
    const { result, rerender, pasar } = montar();
    rerender(reservada);
    act(() => result.current.esperar());
    avanzar(6000);
    expect(result.current.pase).toMatchObject({ esperando: true });
    expect(pasar).not.toHaveBeenCalled();
    rerender(base);
    rerender({ ...reservada, venceEn: '2030-01-01T00:30:00Z' });
    avanzar(5000);
    expect(pasar).toHaveBeenCalledExactlyOnceWith('a');
  });

  it.each([base, { ...base, id: 'b' }, { ...reservada, activo: false }, { ...reservada, liveId: null }, { ...reservada, haySiguiente: false }])(
    'cancela al cambiar de producto, cerrar la reserva, perder la emisión o quedarse sin lista (%#)', (cambio) => {
      const { result, rerender, pasar } = montar();
      rerender(reservada);
      avanzar(1000);
      rerender(cambio);
      avanzar(6000);
      expect(result.current.pase).toBeNull();
      expect(pasar).not.toHaveBeenCalled();
    },
  );

  it('no inicia al recargar reservado, reservar sin lista o reservar sin emitir en esta pestaña', () => {
    const una = montar(reservada);
    const dos = montar();
    const tres = montar({ ...base, activo: false });
    dos.rerender({ ...reservada, haySiguiente: false });
    tres.rerender({ ...reservada, activo: false });
    dos.rerender(reservada);
    tres.rerender(reservada);
    avanzar(6000);
    for (const { result, pasar } of [una, dos, tres]) {
      expect(result.current.pase).toBeNull();
      expect(pasar).not.toHaveBeenCalled();
    }
  });
});
