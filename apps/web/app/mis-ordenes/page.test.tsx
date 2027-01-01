import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'comp-1' } }) }));
const ganadas = vi.hoisted(() => ({ lista: [] as object[], ordenes: new Map<string, object>(), pagos: new Map<string, object>() }));
vi.mock('@/lib/subastas/queries', () => ({ getSubastasDondePuje: async () => [], getSubastasGanadas: async () => ganadas.lista }));
vi.mock('@/lib/subastas/queries-plazos', () => ({
  getOrdenesDeSubastas: async () => ganadas.ordenes, getPagosDeOrdenes: async () => ganadas.pagos,
}));
const falla = vi.hoisted(() => ({ ordenes: false, avisos: false }));
const remata = vi.hoisted(() => ({ retiradas: [] as { subastaId: string; titulo: string; texto: string }[] }));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({
  getOrdenesLive: async () => falla.ordenes ? null : [{
    id: 'ord-live', monto: 650, producto: { titulo: 'Sillón azul', foto: null },
    vendedor: { nombreCompleto: 'Carlos Vera', tiendaSlug: null },
  }],
}));
const devoluciones = vi.hoisted(() => ({ lista: [] as object[] }));
vi.mock('@/lib/pagos/queries', () => ({ getDevoluciones: async () => devoluciones.lista }));
vi.mock('@/lib/subastas/avisos', () => ({
  getAvisosSinLeer: async () => falla.avisos ? null : [
    { id: 'av-1', subastaId: 'sub-9', mensaje: 'La subasta de "Mesa" se canceló porque el producto se vendió en un live.' },
    ...remata.retiradas.map((c) => ({ id: `av-${c.subastaId}`, subastaId: c.subastaId, mensaje: `Remata canceló la subasta de "${c.titulo}".` })),
  ],
  getRetiradasPorRemata: async () => remata.retiradas,
}));

import MisOrdenesPage from './page';

const pagina = async (params: { tab?: string; aviso?: string }) =>
  render(await MisOrdenesPage({ searchParams: Promise.resolve(params) }));

afterEach(() => {
  cleanup();
  falla.ordenes = false;
  falla.avisos = false;
  remata.retiradas = [];
  devoluciones.lista = [];
  ganadas.lista = [];
  ganadas.ordenes = new Map();
  ganadas.pagos = new Map();
});

describe('/mis-ordenes', () => {
  it('lista la compra de un live con enlace por id de orden', async () => {
    await pagina({ tab: 'ganadas' });
    expect(screen.getByRole('link', { name: 'Sillón azul' }).getAttribute('href')).toBe('/ordenes/live/ord-live');
    expect(screen.getByText('Pagada en un live')).toBeTruthy();
    expect(screen.getByText('Bs 650')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ganadas/ }).textContent).toContain('1');
  });

  it('muestra los avisos en cualquier pestaña y permite marcarlos como leídos', async () => {
    await pagina({});
    expect(screen.getByText(/se vendió en un live/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Marcar como leído' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver subasta' }).getAttribute('href')).toBe('/subastas/sub-9');
  });

  it('el formulario del aviso recuerda la pestaña', async () => {
    const { container } = await pagina({ tab: 'ganadas' });
    expect(container.querySelector('input[name="tab"]')?.getAttribute('value')).toBe('ganadas');
  });

  it('si fallan los avisos lo dice y el resto de la página sigue', async () => {
    falla.avisos = true;
    await pagina({ tab: 'ganadas' });
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tus avisos');
    expect(screen.getByRole('link', { name: 'Sillón azul' })).toBeTruthy();
  });

  it('si fallan las compras en lives no dice que no hay ninguna', async () => {
    falla.ordenes = true;
    await pagina({ tab: 'ganadas' });
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tus compras en lives');
    expect(screen.queryByText('Todavía no ganaste ninguna subasta')).toBeNull();
    expect(screen.getByRole('link', { name: /Ganadas/ }).textContent).toContain('–');
    expect(screen.getByRole('button', { name: 'Marcar como leído' })).toBeTruthy();
  });

  it('avisa en cualquier pestaña que un pago tardío se devuelve, o que ya se devolvió', async () => {
    devoluciones.lista = [
      { pagoId: 'p1', titulo: 'Mesa', monto: 350, moneda: 'BOB', estado: 'a_devolver' },
      { pagoId: 'p3', titulo: 'Bolso', monto: 120, moneda: 'BOB', estado: 'a_devolver', compraDevuelta: true },
      { pagoId: 'p2', titulo: 'Silla', monto: 80, moneda: 'BOB', estado: 'devuelto' },
    ];
    await pagina({});
    const region = screen.getByRole('region', { name: 'Devoluciones' });
    expect(region.textContent).toContain('Tu pago de Mesa llegó tarde. Te devolvemos los Bs 350 completos.');
    expect(region.textContent).toContain('Te devolvemos los Bs 120 de Bolso.');
    expect(region.textContent).not.toContain('Tu pago de Bolso llegó tarde');
    expect(region.textContent).toContain('Ya te devolvimos los Bs 80 de Silla.');
  });

  it('una subasta que Remata canceló queda en la lista, sin motivo y sin repetirse como aviso', async () => {
    remata.retiradas = [{ subastaId: 'sub-7', titulo: 'Reloj antiguo', texto: 'Remata canceló esta subasta' }];
    await pagina({});
    expect(screen.getByRole('link', { name: /Reloj antiguo/ }).getAttribute('href')).toBe('/subastas/sub-7');
    expect(screen.getAllByText(/Remata canceló/).map((e) => e.textContent)).toEqual(['Remata canceló esta subasta']);
    expect(screen.getByRole('link', { name: /Pujando/ }).textContent).toContain('1');
    expect(screen.queryByText('No estás pujando en ninguna subasta')).toBeNull();
    expect(screen.getByText(/se vendió en un live/)).toBeTruthy();
  });

  it('sin devoluciones no agrega nada', async () => {
    await pagina({});
    expect(screen.queryByRole('region', { name: 'Devoluciones' })).toBeNull();
  });

  it('avisa si no se pudo marcar', async () => {
    await pagina({ aviso: 'error' });
    expect(screen.getByRole('alert').textContent).toContain('No pudimos marcar el aviso');
  });

  const ganada = (orden: object, pago?: object) => {
    ganadas.lista = [{ id: 'sub-1', precioActual: 350, producto: { titulo: 'Mesa', fotos: [] }, vendedor: { nombreCompleto: 'Ana', tiendaSlug: null } }];
    ganadas.ordenes = new Map([['sub-1', { id: 'o1', estado: 'pago_pendiente', vencePagoEn: null, sinPago: false, ...orden }]]);
    ganadas.pagos = new Map(pago ? [['o1', pago]] : []);
    return pagina({ tab: 'ganadas' });
  };

  it('ganada sin pagar muestra el plazo', async () => {
    await ganada({ vencePagoEn: '2099-01-02T22:31:00Z' });
    expect(screen.getByText('Falta pagar')).toBeTruthy();
    expect(screen.getByText('Pagá antes del viernes 2 a las 18:31. Si no, la compra se cancela.')).toBeTruthy();
  });

  it.each([
    ['ya pagada', { vencePagoEn: '2099-01-02T22:31:00Z' }, { entro: true, qrVence: null }, 'Ganada'],
    ['sin plazo', {}, undefined, 'Ganada'],
    ['cancelada', { estado: 'cancelada', sinPago: true }, undefined, 'Cancelada: no se pagó a tiempo'],
  ])('%s', async (_, orden, pago, texto) => {
    await ganada(orden, pago);
    expect(screen.getByText(texto)).toBeTruthy();
    expect(screen.queryByText('Falta pagar')).toBeNull();
  });
});
