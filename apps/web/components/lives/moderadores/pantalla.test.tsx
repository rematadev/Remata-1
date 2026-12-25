import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PantallaModerador } from './pantalla';
import { crearModeracionMock, CASOS_INVITACION_MOCK } from '@/lib/lives/moderadores/mock';
import { falloModeracion, SIN_PERMISOS } from '@/lib/lives/moderadores/modelo';

vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));
vi.mock('@/lib/lives/moderadores/mock', async (original) => {
  const modulo = await original<typeof import('@/lib/lives/moderadores/mock')>();
  return { ...modulo, crearModeracionMock: vi.fn(modulo.crearModeracionMock) };
});

const chat = { ...SIN_PERMISOS, puede_chat: true };
const ambos = { ...chat, puede_productos: true };
const boton = (name: string | RegExp) => screen.getByRole('button', { name });

async function abrir(permisos = ambos) {
  const moderador = crearModeracionMock();
  const { live_id: id } = await moderador.aceptar({ token: CASOS_INVITACION_MOCK.pendiente }).then((r) => {
    if (!r.ok) throw Error(r.error);
    return r;
  });
  const miembro = (await moderador.ayuda(id)).miembro!;
  const vendedor = crearModeracionMock(true);
  const cambiar = (p: typeof chat) => vendedor.gestionar(id, { tipo: 'permisos', usuario: miembro.usuario_id, permisos: p });
  expect(await cambiar(permisos)).toEqual({ ok: true });
  vi.mocked(crearModeracionMock).mockReturnValueOnce(moderador);
  render(<PantallaModerador liveId={id} acceso="listo" userId={null} mock />);
  await screen.findByRole('heading', { name: /Estás ayudando/ });
  return { id, cambiar, moderador };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

it('mantiene el chat y solo pide productos con permiso; al perderlo cierra la hoja y devuelve el foco', async () => {
  const { cambiar, id, moderador } = await abrir(chat);
  const lista = vi.spyOn(moderador, 'listaProductos');
  const catalogo = vi.spyOn(moderador, 'catalogoProductos');
  expect(screen.getByRole('heading', { name: 'Chat' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Productos del live' })).not.toBeInTheDocument();
  expect(lista).not.toHaveBeenCalled();
  expect(catalogo).not.toHaveBeenCalled();
  await act(async () => { await cambiar(ambos); });
  fireEvent.click(await screen.findByRole('button', { name: 'Ver lista' }));
  expect(lista).toHaveBeenCalledWith(id);
  expect(await screen.findByRole('dialog', { name: 'Lista del live' })).toBeVisible();
  await act(async () => { await cambiar(chat); });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Ya no tenés permiso para: Productos.')).toBeVisible();
  expect(screen.getByRole('heading', { name: /Estás ayudando/ })).toHaveFocus();
  expect(screen.getByRole('heading', { name: 'Chat' })).toBeVisible();
  expect(catalogo).not.toHaveBeenCalled();
});

it('muestra por qué no se edita ni se quita un reservado o vendido y por qué no se quita el que está en pantalla', async () => {
  await abrir();
  fireEvent.click(await screen.findByRole('button', { name: 'Ver lista' }));
  const hoja = within(await screen.findByRole('dialog', { name: 'Lista del live' }));
  const ahora = within(hoja.getByRole('region', { name: 'Ahora en pantalla' }));
  expect(ahora.getByRole('button', { name: /^Editar/ })).toBeVisible();
  expect(ahora.queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument();
  expect(ahora.getByText('Solo el vendedor decide qué sale en pantalla.')).toBeVisible();
  const historial = within(hoja.getByRole('region', { name: 'Ya salieron' }));
  for (const texto of ['No podés cambiar ni quitar un producto reservado.', 'No podés cambiar ni quitar un producto vendido.']) {
    const fila = within(historial.getByText(texto).closest('li')!);
    expect(fila.queryByRole('button', { name: /Editar|Quitar/ })).not.toBeInTheDocument();
  }
  expect(hoja.queryByRole('button', { name: /Mostrar|Esperar|Pasar al siguiente/i })).not.toBeInTheDocument();
});

it('recarga y avisa ante LISTA_CAMBIO; una actualización no pisa la descripción que se está escribiendo', async () => {
  const { moderador, id } = await abrir();
  const leer = vi.spyOn(moderador, 'listaProductos');
  vi.spyOn(moderador, 'gestionarProducto').mockResolvedValueOnce(falloModeracion('LISTA_CAMBIO'));
  fireEvent.click(await screen.findByRole('button', { name: 'Ver lista' }));
  fireEvent.click((await screen.findAllByRole('button', { name: /^Subir/ })).find((b) => b.getAttribute('aria-disabled') === 'false')!);
  expect(await screen.findByText('La lista cambió. Actualizala y volvé a intentar.')).toBeVisible();
  expect(leer.mock.calls.length).toBeGreaterThan(0);
  const lecturasTrasConflicto = leer.mock.calls.length;
  fireEvent.click(screen.getAllByRole('button', { name: /^Editar/ })[0]);
  const descripcion = await screen.findByRole('textbox', { name: 'Descripción' });
  fireEvent.change(descripcion, { target: { value: 'Este borrador no se pierde' } });
  const { gestionarProducto } = crearModeracionMock();
  const productos = await moderador.listaProductos(id);
  if (!productos.ok) throw Error(productos.error);
  await act(async () => {
    expect(await gestionarProducto(id, { tipo: 'editar', id: productos.productoMostradoId!, precio: 5000, descripcion: 'Cambio desde otra pantalla.' })).toEqual({ ok: true });
  });
  expect(leer.mock.calls.length).toBeGreaterThan(lecturasTrasConflicto);
  expect(descripcion).toHaveValue('Este borrador no se pierde');
  vi.spyOn(moderador, 'gestionarProducto').mockResolvedValueOnce(falloModeracion('LIVE_NO_ENCONTRADO'));
  fireEvent.click(boton('Guardar cambios'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Ya no tenés permiso para: Productos.')).toBeVisible();
});
