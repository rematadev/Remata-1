import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AvisoRemata } from '@/lib/avisos-remata/leer';
import { crearFuenteEstudioMock } from '@/lib/lives/estudio/fuente-mock';
import { crearFuenteEstudioSupabase } from '@/lib/lives/estudio/fuente-supabase';
import type { FuenteEstudio, ProductoCatalogo } from '@/lib/lives/estudio/types';
import { Estudio } from './estudio';

vi.mock('@/lib/lives/actions', () => ({ prepararCanalLive: vi.fn(), finalizarLive: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));

const parar = vi.fn();
class Flujo {
  constructor(readonly t: object[] = []) {}
  getTracks() { return this.t; }
  getVideoTracks() { return this.t; }
  getAudioTracks() { return this.t; }
}
const pista = { kind: 'video', enabled: true, stop: parar, addEventListener: () => {}, getSettings: () => ({}) };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal('MediaStream', Flujo);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => new Flujo([pista]), enumerateDevices: async () => [] },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function enVivo(avisos: (liveId: string, catalogo: ProductoCatalogo[]) => AvisoRemata[] | null) {
  const datos = new Map<string, string>();
  const fuente: FuenteEstudio = crearFuenteEstudioMock({
    demoraMs: 0, almacen: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v) },
  });
  const creado = await fuente.crearLive('Muebles');
  const liveId = creado.ok ? creado.id! : '';
  const catalogo = await fuente.catalogo();
  const [primero] = catalogo;
  await fuente.agregarProducto(liveId, primero.id, 650);
  await fuente.iniciar(liveId);
  const pedir = vi.fn(async () => avisos(liveId, catalogo));
  fuente.avisosRemata = pedir;
  render(<Estudio userId={null} ahoraServidor={Date.now()} fuente={fuente} />);
  await screen.findByRole('button', { name: 'Terminar' });
  return { fuente, liveId, pedir, catalogo };
}

const aviso = (liveId: string, accion: string): AvisoRemata => ({
  id: 3, accion, objetivo_tipo: accion === 'live_cortado' ? 'live' : 'live_producto', objetivo_id: 'x', titulo: 'Muebles',
  detalle: accion === 'producto_sacado' ? 'Perfume importado' : null, live_id: liveId,
  motivo: 'Producto prohibido.', creado_en: new Date().toISOString(), vigente: true,
});

it('cuando Remata corta el live lo explica y apaga la cámara', async () => {
  const { fuente, liveId } = await enVivo((id) => [aviso(id, 'live_cortado')]);
  await fuente.finalizar(liveId);
  expect(await screen.findByRole('heading', { name: 'Remata cortó tu live' })).toBeTruthy();
  expect(screen.getByText(/La transmisión terminó hoy a las \d\d:\d\d\./)).toBeTruthy();
  expect(screen.getByText('Producto prohibido.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ver mis ventas' }).getAttribute('href')).toBe('/mis-subastas');
  expect(parar).toHaveBeenCalled();
});

it.each([
  ['es un cierre normal', () => []],
  ['no se pueden leer los avisos', () => null],
])('muestra el mensaje de siempre si %s', async (_caso, avisos) => {
  const { fuente, liveId, pedir } = await enVivo(avisos);
  pedir.mockClear();
  await fuente.finalizar(liveId);
  expect(await screen.findByRole('heading', { name: 'Tu live terminó' })).toBeTruthy();
  expect(pedir).toHaveBeenCalled();
  expect(screen.queryByText('Remata cortó tu live')).toBeNull();
});

it('avisa el producto que Remata sacó sin cortar la transmisión', async () => {
  await enVivo((id) => [aviso(id, 'producto_sacado')]);
  expect(await screen.findByText('Remata sacó un producto')).toBeTruthy();
  expect(screen.getByText('Perfume importado')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Terminar' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
  expect(screen.queryByText('Remata sacó un producto')).toBeNull();
  expect(parar).not.toHaveBeenCalled();
});

it('el catálogo no vuelve a ofrecer el producto que Remata sacó del live', async () => {
  const { catalogo } = await enVivo((id, c) => [{ ...aviso(id, 'producto_sacado'), producto_id: c[1].id }]);
  await screen.findByText('Remata sacó un producto');
  fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
  const dialogo = await screen.findByRole('dialog');
  expect(dialogo.textContent).not.toContain(catalogo[1].titulo);
  expect(dialogo.textContent).toContain(catalogo[2].titulo);
});

it('avisa el tag que Remata quitó, con su motivo', async () => {
  await enVivo((id) => [{ ...aviso(id, 'tag_quitado'), detalle: 'Bebé' }]);
  expect(await screen.findByText('Remata quitó un tag')).toBeTruthy();
  expect(screen.getByText('#Bebé')).toBeTruthy();
  expect(screen.getByText('Producto prohibido.')).toBeTruthy();
  expect(screen.queryByText('Remata sacó un producto')).toBeNull();
});

it('traduce que Remata sacó el producto al armar la lista', async () => {
  const cliente = { rpc: async () => ({ data: { ok: false, codigo: 'PRODUCTO_RETIRADO', error: 'x' }, error: null }) };
  const fuente = crearFuenteEstudioSupabase(cliente as never, 'u', {} as never);
  expect(await fuente.agregarProducto('l', 'p', 10)).toEqual({
    ok: false, codigo: 'PRODUCTO_RETIRADO', error: 'Remata sacó este producto de este live y no se puede volver a poner.',
  });
});
