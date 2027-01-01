import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ consultar: vi.fn(), yo: vi.fn() }));
vi.mock('@/lib/moderacion/acciones', () => ({ consultar: m.consultar }));
vi.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({ auth: { getSession: async () => ({ data: { session: m.yo() ? { user: { id: m.yo() } } : null } }) } }),
}));

import { ListaChat } from '@/components/lives/feed/chat';
import type { Live, Mensaje } from '@/lib/lives/feed/types';
import { BotonDenunciar } from './denunciar';

const responder = (denunciar: unknown, mia: unknown = null) => m.consultar.mockImplementation(async (f: string) => {
  if (f === 'mi_denuncia') return { ok: true, denuncia: mia };
  if (denunciar instanceof Error) throw denunciar;
  return denunciar;
});
const abrir = () => {
  render(<BotonDenunciar tipo="subasta" id="s1" titulo="Reloj" detalle="Publicado por Diego" />);
  fireEvent.click(screen.getByRole('button', { name: 'Denunciar esta publicación' }));
};
const enviar = (name = 'Enviar denuncia') => fireEvent.click(screen.getByRole('button', { name }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => { vi.resetAllMocks(); m.yo.mockReturnValue('u9'); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(cleanup);

it('pide un motivo y envía', async () => {
  responder({ ok: true });
  abrir();
  await screen.findByText('¿Qué pasa?');
  expect((screen.getByRole('button', { name: 'Enviar denuncia' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: /Es falso o engaña/ }));
  enviar();
  await screen.findByText('Recibimos tu denuncia');
  expect(m.consultar).toHaveBeenCalledWith('denunciar', { p_tipo: 'subasta', p_objetivo_id: 's1', p_motivo: 'falso', p_detalle: null });
  expect(document.activeElement?.textContent).toBe('Listo');
});

it('con «Otra cosa» hay que contar qué pasó', async () => {
  responder({ ok: true });
  abrir();
  fireEvent.click(await screen.findByRole('radio', { name: 'Otra cosa' }));
  enviar();
  expect(screen.getByRole('alert').textContent).toBe('Contanos qué pasó antes de enviar.');
  expect(m.consultar).not.toHaveBeenCalledWith('denunciar', expect.anything());
});

it('si falla no pierde lo escrito', async () => {
  responder(new Error('red'));
  abrir();
  fireEvent.click(await screen.findByRole('radio', { name: 'Otra cosa' }));
  fireEvent.change(screen.getByLabelText(/Contanos más/), { target: { value: 'Algo raro' } });
  enviar();
  expect((await screen.findByRole('alert')).textContent).toMatch(/Lo que escribiste sigue acá/);
  expect((screen.getByLabelText(/Contanos más/) as HTMLTextAreaElement).value).toBe('Algo raro');
  responder({ ok: true });
  enviar('Probar de nuevo');
  await screen.findByText('Recibimos tu denuncia');
});

it('si ya la denunció, se lo cuenta', async () => {
  responder(null, { creado_en: '2026-12-31T15:00:00Z', revisada: false });
  abrir();
  await screen.findByText('Ya denunciaste esta publicación');
  expect(screen.getByText(/La estamos revisando/)).toBeTruthy();
});

it('sin ingresar, vuelve al mismo lugar', async () => {
  m.yo.mockReturnValue(null);
  window.history.replaceState(null, '', '/subastas/s1');
  abrir();
  const enlace = await screen.findByRole('link', { name: 'Ingresar' });
  expect(decodeURIComponent(enlace.getAttribute('href')!)).toContain('/subastas/s1');
});

it('no se ofrece en la tienda propia', async () => {
  render(<BotonDenunciar tipo="cuenta" id="u9" duenoId="u9" titulo="Yo" />);
  await waitFor(() => expect(screen.queryByRole('button')).toBeNull());
});

it('con la sesión vencida ofrece ingresar sin perder lo escrito; con la cuenta restringida, no', async () => {
  responder({ ok: false, codigo: 'NO_AUTORIZADO', error: 'x' });
  abrir();
  fireEvent.click(await screen.findByRole('radio', { name: /Es falso o engaña/ }));
  enviar();
  expect((await screen.findByRole('link', { name: 'Ingresar en otra pestaña' })).getAttribute('target')).toBe('_blank');
  responder({ ok: false, codigo: 'CUENTA_RESTRINGIDA', error: 'x' });
  enviar('Probar de nuevo');
  await screen.findByText('Tu cuenta no puede denunciar mientras no esté habilitada.');
  expect(screen.queryByRole('link')).toBeNull();
});

it('el mensaje puede salir del chat mientras se escribe la denuncia', async () => {
  responder({ ok: true });
  const live = { id: 'l1', mensajesOcultos: [] } as unknown as Live;
  const mensaje = { id: 'm1', autorNombre: 'Beto', texto: 'Hola', esVendedor: false, creadoEn: '' };
  const chat = (mensajes: Mensaje[]) => <ListaChat live={live} mensajes={mensajes} propios={[]} activo userId="u9" />;
  const { rerender } = render(chat([mensaje]));
  fireEvent.click(screen.getByRole('button', { name: 'Denunciar el mensaje de Beto' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Otra cosa' }));
  fireEvent.change(screen.getByLabelText(/Contanos más/), { target: { value: 'Algo raro' } });
  rerender(chat([]));
  expect((screen.getByLabelText(/Contanos más/) as HTMLTextAreaElement).value).toBe('Algo raro');
  enviar();
  await screen.findByText('Recibimos tu denuncia');
});
