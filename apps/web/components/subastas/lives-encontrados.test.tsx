import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SubastasPage from '@/app/subastas/page';

const mocks = vi.hoisted(() => ({ cliente: vi.fn(), buscar: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: mocks.cliente }));
vi.mock('@/lib/lives/buscar/consultar', () => ({ buscarLives: mocks.buscar }));
vi.mock('@/lib/subastas/queries', () => ({ getSubastasActivas: async () => [], getCategorias: async () => [] }));
vi.mock('@/components/subastas/feed-header', () => ({ FeedHeader: () => null }));
vi.mock('@/components/subastas/feed-realtime-refresher', () => ({ FeedRealtimeRefresher: () => null }));
vi.mock('@/components/subastas/search-bar', () => ({ SearchBar: () => null }));
vi.mock('@/components/subastas/subastas-sidebar', () => ({ SubastasSidebar: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cliente.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const montar = async (q?: string) => render(await SubastasPage({ searchParams: Promise.resolve(q === undefined ? {} : { q }) }));
const fila = () => screen.queryByRole('region', { name: 'En vivo ahora' });

describe('lives en /subastas', () => {
  it('muestra arriba los lives al aire que coinciden', async () => {
    mocks.buscar.mockResolvedValue([{ id: 'a', titulo: 'Ropa', vendedorNombre: 'Ana', tags: ['Bebé'], motivo: 'producto' }]);
    await montar('bebé');
    expect(mocks.buscar).toHaveBeenCalledWith({}, 'bebé');
    const link = screen.getByRole('link', { name: /Ropa/ });
    expect(link.getAttribute('href')).toBe('/lives/a');
    expect(link.textContent).toContain('Ana');
    expect(link.textContent).toContain('#Bebé');
    expect(link.textContent).toContain('Por un producto');
  });

  it('sin q no consulta ni cambia nada', async () => {
    await montar();
    await montar('   ');
    expect(mocks.cliente).not.toHaveBeenCalled();
    expect(mocks.buscar).not.toHaveBeenCalled();
    expect(fila()).toBeNull();
  });

  it('sin coincidencias no muestra la fila', async () => {
    mocks.buscar.mockResolvedValue([]);
    await montar('nada');
    expect(fila()).toBeNull();
  });

  it('si la consulta falla la página funciona igual y el registro no lleva lo buscado', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.buscar.mockRejectedValue(new Error('falló buscando dato-privado'));
    await montar('dato-privado');
    expect(fila()).toBeNull();
    expect(screen.getByText('No hay subastas activas')).toBeTruthy();
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('dato-privado');
  });

  it('en modo de muestra usa los lives de muestra', async () => {
    mocks.cliente.mockResolvedValue(null);
    await montar('muebles');
    expect(screen.getByRole('link', { name: /Live de Valeria Rojas/ })).toBeTruthy();
  });
});
