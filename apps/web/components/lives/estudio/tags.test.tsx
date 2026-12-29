import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Estudio } from './estudio';
import type { CrearEmisor } from '@/lib/lives/estudio/emisor';
import { crearFuenteEstudioMock } from '@/lib/lives/estudio/fuente-mock';
import type { FuenteEstudio, ResultadoTags } from '@/lib/lives/estudio/types';
import { NOTA_TAGS } from '@/lib/lives/tags';

vi.mock('@/lib/lives/actions', () => ({ prepararCanalLive: vi.fn(), finalizarLive: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));

class Flujo {
  constructor(readonly t: { kind: string }[]) {}
  getTracks() { return this.t; }
  getVideoTracks() { return this.t.filter((p) => p.kind === 'video'); }
  getAudioTracks() { return this.t.filter((p) => p.kind === 'audio'); }
}
const pista = (kind: string) => ({ kind, enabled: true, stop: vi.fn(), addEventListener: vi.fn(), getSettings: () => ({}) });
const emisor = { iniciar: vi.fn(async () => {}), cambiarMedios: vi.fn(async () => {}), encuadrar: vi.fn(), destruir: vi.fn() };
const crearEmisor: CrearEmisor = () => emisor;

const memoria = () => {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
};
const nuevaFuente = (almacen = memoria()) => crearFuenteEstudioMock({ almacen, demoraMs: 0 });
const montar = (fuente: FuenteEstudio) =>
  render(<Estudio userId={null} ahoraServidor={Date.now()} fuente={fuente} crearEmisor={crearEmisor} />);
const fallo = (error: string): ResultadoTags => ({ ok: false, codigo: 'TAG_BLOQUEADO', error });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('MediaStream', Flujo);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => new Flujo([pista('video'), pista('audio')]), enumerateDevices: async () => [] },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const campo = () => screen.findByLabelText('Tags (opcional)');
const escribir = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const enter = (input: HTMLElement) => fireEvent.keyDown(input, { key: 'Enter' });
const puestos = () => screen.queryAllByRole('button', { name: /^Quitar tag / }).map((b) => b.getAttribute('aria-label')!.slice(11));
const titulo = async (value = 'Living') => fireEvent.change(await screen.findByLabelText('Título del live'), { target: { value } });
async function salir() {
  const boton = screen.getByRole('button', { name: /^Salir en vivo/ });
  await waitFor(() => expect(boton).toBeEnabled());
  fireEvent.click(boton);
  await waitFor(() => expect(screen.getByText('En vivo')).toBeInTheDocument());
}
async function preparado(fuente: FuenteEstudio, tags: string[] = []) {
  const creado = await fuente.crearLive('Muebles');
  const liveId = creado.ok ? creado.id! : '';
  if (tags.length) await fuente.guardarTags(liveId, tags);
  return liveId;
}

describe('tags al preparar', () => {
  it('muestra la nota siempre y agrega con Enter, coma o el botón, con contador', async () => {
    const fuente = nuevaFuente();
    montar(fuente);
    const input = await campo();
    expect(screen.getByText(NOTA_TAGS)).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription(expect.stringContaining(NOTA_TAGS));
    expect(screen.getByText('0 de 5')).toBeInTheDocument();
    escribir(input, '#Bebé');
    enter(input);
    escribir(input, 'ropa,');
    escribir(input, 'cunas');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar tag' }));
    expect(puestos()).toEqual(['Bebé', 'ropa', 'cunas']);
    expect(screen.getByText('3 de 5')).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(await fuente.liveAbierto()).toBeNull();
  });

  it('anuncia el texto inválido y lo conserva', async () => {
    montar(nuevaFuente());
    const input = await campo();
    escribir(input, 'x');
    enter(input);
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí al menos 2 letras.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveValue('x');
    expect(puestos()).toEqual([]);
  });

  it('al quitar un tag deja el foco en el siguiente y al final en el campo', async () => {
    montar(nuevaFuente());
    const input = await campo();
    escribir(input, 'uno,dos,');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar tag uno' }));
    expect(screen.getByRole('button', { name: 'Quitar tag dos' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar tag dos' }));
    expect(input).toHaveFocus();
  });

  it('sugiere según las subcategorías de los productos cargados', async () => {
    const fuente = nuevaFuente();
    const liveId = await preparado(fuente);
    await fuente.agregarProducto(liveId, 'lampara', 120);
    montar(fuente);
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar tag sugerido Decoración e iluminación' }));
    expect(puestos()).toEqual(['Decoración e iluminación']);
    expect(screen.queryByRole('button', { name: 'Agregar tag sugerido Decoración e iluminación' })).toBeNull();
    await waitFor(async () => expect(await fuente.tags(liveId)).toEqual(['Decoración e iluminación']));
  });

  it('guarda al salir en vivo los tags puestos y el texto sin agregar', async () => {
    const fuente = nuevaFuente();
    montar(fuente);
    await titulo();
    const input = await campo();
    escribir(input, 'bebé,');
    escribir(input, 'cunas');
    await salir();
    const live = (await fuente.liveAbierto())!;
    await waitFor(async () => expect(await fuente.tags(live.id)).toEqual(['bebé', 'cunas']));
    expect(screen.getByRole('button', { name: 'Tags · 2' })).toBeInTheDocument();
  });

  it('sin tags sale al aire como antes y no guarda nada', async () => {
    const fuente = nuevaFuente();
    const guardar = vi.spyOn(fuente, 'guardarTags');
    montar(fuente);
    await titulo();
    escribir(await campo(), 'x');
    await salir();
    expect(guardar).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('guarda apenas el live se crea al preparar, y luego cada cambio', async () => {
    const fuente = nuevaFuente();
    montar(fuente);
    await titulo();
    escribir(await campo(), 'bebé,');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar del catálogo' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Agregar Lámpara de mesa' }));
    await waitFor(async () => expect((await fuente.liveAbierto())?.productos).toHaveLength(1));
    const { id } = (await fuente.liveAbierto())!;
    await waitFor(async () => expect(await fuente.tags(id)).toEqual(['bebé']));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar tag bebé' }));
    await waitFor(async () => expect(await fuente.tags(id)).toEqual([]));
  });

  it('si falla el primer guardado al preparar, no se pierde lo elegido', async () => {
    const fuente = nuevaFuente();
    vi.spyOn(fuente, 'guardarTags').mockResolvedValueOnce(fallo('Sin conexión.'));
    montar(fuente);
    await titulo();
    escribir(await campo(), 'bebé,');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar del catálogo' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Agregar Lámpara de mesa' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar guardar los tags' }));
    const { id } = (await fuente.liveAbierto())!;
    await waitFor(async () => expect(await fuente.tags(id)).toEqual(['bebé']));
    expect(puestos()).toEqual(['bebé']);
  });

  it('si fallan al salir, sale igual, avisa y deja reintentar', async () => {
    const fuente = nuevaFuente();
    const guardar = vi.spyOn(fuente, 'guardarTags').mockResolvedValueOnce(fallo('Sin conexión.'));
    montar(fuente);
    await titulo();
    escribir(await campo(), 'bebé,');
    await salir();
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar tus tags. Sin conexión.');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar guardar los tags' }));
    const { id } = (await fuente.liveAbierto())!;
    await waitFor(async () => expect(await fuente.tags(id)).toEqual(['bebé']));
    expect(guardar).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('al recargar muestra los tags guardados', async () => {
    const almacen = memoria();
    await preparado(nuevaFuente(almacen), ['bebé', 'cunas']);
    montar(nuevaFuente(almacen));
    await waitFor(() => expect(puestos()).toEqual(['bebé', 'cunas']));
  });

  it('si no se pueden leer no deja pisarlos y permite reintentar', async () => {
    const fuente = nuevaFuente();
    await preparado(fuente, ['bebé']);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(fuente, 'tags').mockRejectedValueOnce(new Error('red'));
    montar(fuente);
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos leer tus tags.');
    expect(await campo()).toHaveAttribute('readonly');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar leer los tags' }));
    await waitFor(() => expect(puestos()).toEqual(['bebé']));
  });

  it('descartar el live vacía los tags', async () => {
    const fuente = nuevaFuente();
    await preparado(fuente, ['bebé']);
    montar(fuente);
    await waitFor(() => expect(puestos()).toEqual(['bebé']));
    fireEvent.click(screen.getByRole('button', { name: 'Descartar este live' }));
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(puestos()).toEqual([]);
  });
});

describe('tags en vivo', () => {
  async function alAire(fuente: FuenteEstudio, tags: string[] = []) {
    const liveId = await preparado(fuente, tags);
    await fuente.iniciar(liveId);
    montar(fuente);
    const boton = await screen.findByRole('button', { name: tags.length ? `Tags · ${tags.length}` : 'Tags' });
    boton.focus();
    fireEvent.click(boton);
    return { liveId, boton, hoja: screen.getByRole('dialog', { name: 'Tags del live' }) };
  }

  it('cambia los tags desde una hoja y devuelve el foco al cerrar', async () => {
    const fuente = nuevaFuente();
    const { liveId, boton, hoja } = await alAire(fuente, ['bebé']);
    const input = within(hoja).getByLabelText('Tags (opcional)');
    expect(within(hoja).getByText(NOTA_TAGS)).toBeInTheDocument();
    escribir(input, 'cunas');
    enter(input);
    await waitFor(async () => expect(await fuente.tags(liveId)).toEqual(['bebé', 'cunas']));
    fireEvent.click(within(hoja).getByRole('button', { name: 'Cerrar tags' }));
    expect(boton).toHaveFocus();
    expect(boton).toHaveTextContent('Tags · 2');
  });

  it('si el guardado falla muestra el error del servidor y deja la lista anterior', async () => {
    const fuente = nuevaFuente();
    const { hoja } = await alAire(fuente, ['bebé']);
    vi.spyOn(fuente, 'guardarTags').mockResolvedValueOnce(fallo('Ese tag no se puede usar.'));
    escribir(within(hoja).getByLabelText('Tags (opcional)'), 'prohibido,');
    expect(await within(hoja).findByRole('alert')).toHaveTextContent('Ese tag no se puede usar.');
    expect(puestos()).toEqual(['bebé']);
    expect(within(hoja).queryByRole('button', { name: /Reintentar/ })).toBeNull();
  });

  it('manda los cambios de a uno y queda el último', async () => {
    const fuente = nuevaFuente();
    const { liveId, hoja } = await alAire(fuente);
    const real = fuente.guardarTags;
    let soltar!: () => void;
    const espera = new Promise<void>((ok) => { soltar = ok; });
    const guardar = vi.spyOn(fuente, 'guardarTags').mockImplementationOnce(async (id, tags) => {
      await espera;
      return real(id, tags);
    });
    const input = within(hoja).getByLabelText('Tags (opcional)');
    escribir(input, 'uno,');
    escribir(input, 'dos,');
    escribir(input, 'tres,');
    expect(guardar).toHaveBeenCalledTimes(1);
    await act(async () => soltar());
    await waitFor(async () => expect(await fuente.tags(liveId)).toEqual(['uno', 'dos', 'tres']));
    expect(guardar.mock.calls.map((c) => c[1])).toEqual([['uno'], ['uno', 'dos', 'tres']]);
    expect(puestos()).toEqual(['uno', 'dos', 'tres']);
  });
});
