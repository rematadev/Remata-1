import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SubastaCard } from '@/components/subastas/subasta-card';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';
import type { SubastaFeedItem } from '@/lib/subastas/types';
import { VistaAbierta } from './vista-abierta';

const { soltar, observar, parar, mirar } = vi.hoisted(() => {
  const soltar = vi.fn();
  const parar = vi.fn();
  return { soltar, parar, observar: vi.fn(() => soltar), mirar: vi.fn(() => parar) };
});
vi.mock('@/lib/vistas/vistas', () => ({ observarTarjeta: observar, mirar }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const BASE = MOCK_SUBASTAS[0] as SubastaFeedItem;

describe('vistas', () => {
  it('la tarjeta de una subasta activa se observa entera, sin cambiar lo que se ve', () => {
    const { container, unmount } = render(<SubastaCard subasta={{ ...BASE, estado: 'activa' }} />);
    const tarjeta = container.firstElementChild!;
    expect(observar).toHaveBeenCalledWith(tarjeta, 'subasta', BASE.id);
    expect(tarjeta.querySelector(':scope > span[hidden]')).toBeTruthy();
    unmount();
    expect(soltar).toHaveBeenCalledTimes(1);
  });

  it.each(['pausada', 'finalizada', 'cancelada', 'programada'] as const)('la tarjeta %s no se observa', (estado) => {
    render(<SubastaCard subasta={{ ...BASE, estado }} />);
    expect(observar).not.toHaveBeenCalled();
  });

  it('lo abierto se mira mientras está montado', () => {
    const { unmount, container } = render(<VistaAbierta tipo="subasta" id="a" />);
    expect(mirar).toHaveBeenCalledWith('subasta', 'a');
    expect(container.innerHTML).toBe('');
    unmount();
    expect(parar).toHaveBeenCalledTimes(1);
  });
});
