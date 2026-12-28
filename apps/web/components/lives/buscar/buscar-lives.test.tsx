import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResultadoLive } from '@/lib/lives/buscar/types';
import { crearFuenteMock } from '@/lib/lives/feed/fuente-mock';
import { MOCK_LIVE_MUSICA } from '@/lib/mocks/lives';
import { LivesFeed } from '../feed/lives-feed';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Fuente = ReturnType<typeof crearFuenteMock>;

function montar(userId: string | null = 'yo', preparar: (f: Fuente) => void = () => {}) {
  const datos = new Map<string, string>();
  const fuente = crearFuenteMock({
    almacen: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v) },
    ahora: () => 1_000_000,
  });
  preparar(fuente);
  render(
    <LivesFeed
      userId={userId}
      ahoraServidor={1_000_000}
      fuente={fuente}
      reloj={{ ahora: () => 1_000_000, ajustar: () => {} }}
      crearReproductor={() => ({ silenciar() {}, destruir() {} })}
      sincronizarReloj={async () => {}}
    />,
  );
  return fuente;
}

const visible = () => within(document.querySelector<HTMLElement>('section[aria-label]:not([inert])')!);
const valeria = () => screen.findByRole('region', { name: 'Live de Valeria Rojas' });
const resultado = (id: string, titulo: string): ResultadoLive => ({ id, titulo, vendedorNombre: 'Alguien', tags: [], motivo: 'tag' });
const escribir = (texto: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar lives' }), { target: { value: texto } });

async function abrirBuscador() {
  await valeria();
  const boton = visible().getByRole('button', { name: 'Buscar lives' });
  boton.focus();
  fireEvent.click(boton);
  return screen.findByRole('dialog', { name: 'Buscar lives' });
}

describe('buscador de lives', () => {
  it('sin sesión busca y al tocar un resultado abre ese live primero', async () => {
    montar(null);
    const hoja = await abrirBuscador();
    escribir('guitarra');
    const item = await within(hoja).findByRole('button', { name: /Live de Diego Suárez/ });
    expect(item.textContent).toContain('Diego Suárez');
    expect(item.textContent).toContain('#Instrumentos');
    expect(item.textContent).toContain('Por un producto');
    fireEvent.click(item);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getAllByRole('region')[0]!.getAttribute('aria-label')).toBe('Live de Diego Suárez');
    await waitFor(() => expect(window.location.pathname).toBe(`/lives/${MOCK_LIVE_MUSICA}`));
    expect(screen.getAllByRole('region', { name: /^Live de/ })).toHaveLength(3);
  });

  it('no muestra motivo cuando coincide el tag y devuelve el foco al cerrar', async () => {
    montar();
    const hoja = await abrirBuscador();
    escribir('muebles');
    const item = await within(hoja).findByRole('button', { name: /Live de Valeria Rojas/ });
    expect(item.textContent).not.toContain('Por ');
    fireEvent.click(within(hoja).getByRole('button', { name: 'Cerrar el buscador' }));
    expect(document.activeElement).toBe(visible().getByRole('button', { name: 'Buscar lives' }));
  });

  it('un tag del live abre la búsqueda con ese tag', async () => {
    montar();
    await valeria();
    fireEvent.click(visible().getByRole('button', { name: 'Buscar lives con el tag Muebles' }));
    const campo = await screen.findByRole('searchbox', { name: 'Buscar lives' });
    expect((campo as HTMLInputElement).value).toBe('Muebles');
    expect(await within(screen.getByRole('dialog')).findByRole('button', { name: /Live de Valeria Rojas/ })).toBeTruthy();
  });

  it('sin resultados lo dice y ofrece buscar en subastas', async () => {
    montar();
    const hoja = await abrirBuscador();
    escribir('heladera & cía');
    expect(await within(hoja).findByText('No hay lives al aire con “heladera & cía”.')).toBeTruthy();
    expect(within(hoja).getByRole('link', { name: 'Buscar en subastas' }).getAttribute('href')).toBe('/subastas?q=heladera%20%26%20c%C3%ADa');
  });

  it('espera mientras se escribe y descarta una respuesta vieja', async () => {
    const pedidos = new Map<string, (r: ResultadoLive[]) => void>();
    const buscar = vi.fn((q: string) => new Promise<ResultadoLive[]>((resolver) => pedidos.set(q, resolver)));
    montar('yo', (f) => { f.buscar = buscar; });
    const hoja = await abrirBuscador();
    escribir('cu');
    escribir('cuna');
    await waitFor(() => expect(buscar).toHaveBeenCalledTimes(1));
    expect(buscar).toHaveBeenCalledWith('cuna');
    expect(within(hoja).getByRole('status').textContent).toContain('Buscando');
    escribir('cama');
    await waitFor(() => expect(buscar).toHaveBeenCalledWith('cama'));
    await act(async () => pedidos.get('cama')!([resultado('2', 'Camas')]));
    await act(async () => pedidos.get('cuna')!([resultado('1', 'Cunas')]));
    expect(within(hoja).getByText('Camas')).toBeTruthy();
    expect(within(hoja).queryByText('Cunas')).toBeNull();
  });

  it('ante un error permite reintentar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const buscar = vi.fn().mockRejectedValueOnce(new Error('red')).mockResolvedValue([resultado('1', 'Cunas')]);
    montar('yo', (f) => { f.buscar = buscar; });
    const hoja = await abrirBuscador();
    escribir('cuna');
    expect((await within(hoja).findByRole('alert')).textContent).toContain('No pudimos buscar');
    fireEvent.click(within(hoja).getByRole('button', { name: 'Reintentar' }));
    expect(await within(hoja).findByText('Cunas')).toBeTruthy();
  });

  it('avisa si el live elegido ya no está al aire', async () => {
    montar('yo', (f) => { f.buscar = async () => [resultado('no-existe', 'Cunas')]; });
    const hoja = await abrirBuscador();
    escribir('cuna');
    fireEvent.click(await within(hoja).findByRole('button', { name: /Cunas/ }));
    expect((await within(hoja).findByRole('alert')).textContent).toContain('Ese live ya no está al aire.');
  });

  it('también se puede buscar sin ningún live al aire', async () => {
    montar('yo', (f) => { f.listar = async () => []; });
    await screen.findByText('No hay lives ahora');
    fireEvent.click(screen.getByRole('button', { name: 'Buscar lives' }));
    escribir('zapatillas');
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /Live de Lucía Méndez/ }));
    expect(await screen.findByRole('region', { name: 'Live de Lucía Méndez' })).toBeTruthy();
  });
});
