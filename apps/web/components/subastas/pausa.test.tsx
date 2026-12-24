import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Manejador = (payload: { new: object }) => void;
const manejadores = vi.hoisted(() => new Map<string, Manejador>());

vi.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => {
    const canal = {
      on: (_: string, filtro: { table: string }, manejador: Manejador) => {
        manejadores.set(filtro.table, manejador);
        return canal;
      },
      subscribe: () => canal,
    };
    return { channel: () => canal, removeChannel: () => {} };
  },
}));
vi.mock('@/lib/subastas/actions', () => ({ pujarEnSubasta: vi.fn() }));

import { getMockSubastaDetalle, MOCK_SUBASTAS } from '@/lib/mocks/data';
import type { SubastaDetalle } from '@/lib/subastas/types';
import { SubastaCard } from './subasta-card';
import { SubastaDetailView } from './subasta-detail-view';

const base = getMockSubastaDetalle(MOCK_SUBASTAS[0]!.id)!;
const detalle = (cambios: Partial<SubastaDetalle>): SubastaDetalle => ({
  ...base, estado: 'pausada', finalizaEn: new Date(Date.now() + 3_600_000).toISOString(), ...cambios,
});
const vista = (cambios: Partial<SubastaDetalle> = {}) =>
  render(<SubastaDetailView subasta={detalle(cambios)} pujasIniciales={[]} userId="buyer-1" />);
const actualizar = (fila: object) =>
  act(() => manejadores.get('subastas')!({ new: { precio_actual: base.precioActual, total_pujas: base.totalPujas, ...fila } }));

afterEach(cleanup);

describe('subasta en pausa', () => {
  it('el detalle explica la pausa, sin puja ni cuenta regresiva ni "terminó"', () => {
    const { container } = vista();
    expect(screen.getByText('En pausa')).toBeTruthy();
    expect(screen.getByText(/Alguien lo reservó en un live/)).toBeTruthy();
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByText('Tiempo restante')).toBeNull();
    expect(container.textContent).not.toMatch(/termin/i);
  });

  it('al reanudarse cuenta con el nuevo cierre y vuelve a aceptar pujas', () => {
    const { container } = vista({ finalizaEn: '2000-01-01T00:00:00Z' });
    actualizar({ estado: 'activa', finaliza_en: new Date(Date.now() + 2 * 3_600_000 + 30_000).toISOString() });
    expect(screen.queryByText('En pausa')).toBeNull();
    expect(screen.getByText(/^2h 0m$/)).toBeTruthy();
    expect(container.querySelector('form')).not.toBeNull();
  });

  it('si se cancela desde la pausa dice que se vendió en un live', () => {
    const { container } = vista();
    actualizar({ estado: 'cancelada', finaliza_en: base.finalizaEn });
    expect(screen.getByText(/se vendió en un live/)).toBeTruthy();
    expect(screen.queryByText('Tiempo restante')).toBeNull();
    expect(container.querySelector('form')).toBeNull();
  });

  it('una subasta cancelada al cargar no muestra cuenta regresiva', () => {
    vista({ estado: 'cancelada', vendidaEnLive: false });
    expect(screen.getByText('Esta subasta se canceló.')).toBeTruthy();
    expect(screen.queryByText('Tiempo restante')).toBeNull();
  });

  it.each([['pausada', 'En pausa'], ['cancelada', 'Cancelada']] as const)('la tarjeta %s muestra "%s" y ningún timer', (estado, etiqueta) => {
    render(<SubastaCard subasta={{ ...MOCK_SUBASTAS[0]!, estado, finalizaEn: new Date(Date.now() + 3_600_000).toISOString() }} />);
    expect(screen.getByText(etiqueta)).toBeTruthy();
    expect(screen.queryByText(/^\d+[hm] \d+[ms]$/)).toBeNull();
  });
});
