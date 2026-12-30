import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteMock } from '@/lib/lives/feed/fuente-mock';
import { LivesFeed } from './lives-feed';

const { parar, mirar } = vi.hoisted(() => {
  const parar = vi.fn();
  return { parar, mirar: vi.fn<(tipo: string, id: string) => () => void>(() => parar) };
});
vi.mock('@/lib/vistas/vistas', () => ({ mirar, observarTarjeta: () => () => {} }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('vistas en el feed de lives', () => {
  it('solo mira el live en pantalla', async () => {
    const fuente = crearFuenteMock({ almacen: { getItem: () => null, setItem: () => {} }, ahora: () => 1_000_000 });
    const lives = await fuente.listar();
    render(
      <LivesFeed
        userId={null} ahoraServidor={1_000_000} fuente={fuente} reloj={{ ahora: () => 1_000_000, ajustar: () => {} }}
        crearReproductor={() => ({ silenciar: () => {}, destruir: () => {} })} sincronizarReloj={async () => {}}
      />,
    );
    const primero = await screen.findByRole('region', { name: `Live de ${lives[0]!.vendedorNombre}` });
    await waitFor(() => expect(mirar.mock.calls).toEqual([['live', lives[0]!.id]]));
    fireEvent.click(within(primero).getByRole('button', { name: 'Live siguiente' }));
    expect(parar).toHaveBeenCalledTimes(1);
    expect(mirar.mock.calls.at(-1)).toEqual(['live', lives[1]!.id]);
  });
});
