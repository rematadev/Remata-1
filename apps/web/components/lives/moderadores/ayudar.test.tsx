import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { rpc, ruta, cliente } = vi.hoisted(() => ({ rpc: vi.fn(), ruta: { valor: '/' }, cliente: { valor: null as unknown } }));
vi.mock('next/navigation', () => ({ usePathname: () => ruta.valor }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => cliente.valor }));

import { crearModeracionMock } from '@/lib/lives/moderadores/mock';
import { MOCK_LIVE_CASA } from '@/lib/mocks/lives';
import { AvisoAyuda } from './aviso-ayuda';
import { PantallaAyudar } from './ayudar';

const LIVE = '11111111-1111-4111-8111-111111111111';
const base = { live_id: LIVE, vendedor_nombre: 'Vende R.', live_titulo: 'Zapas', live_estado: 'en_vivo',
  puede_chat: true, puede_productos: false, puede_vendido: false };
const invitacion = { ...base, invitacion_id: '22222222-2222-4222-8222-222222222222' };
const responder = (invitaciones: object[], ayudando: object[]) => rpc.mockResolvedValue({ data: { ok: true, invitaciones, ayudando }, error: null });

beforeEach(() => {
  window.localStorage.clear();
  ruta.valor = '/';
  cliente.valor = { schema: () => ({ rpc }) };
});
afterEach(() => { cleanup(); rpc.mockReset(); });

it('la franja lleva a la invitación desde cualquier página de Remata', async () => {
  responder([invitacion], []);
  render(<AvisoAyuda userId="yo" />);
  expect(await screen.findByText('Vende R. te invitó a ayudar en su live.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Ver invitación' })).toHaveAttribute('href', '/lives/ayudar');
});

it('la franja vuelve directo al live donde ya ayuda', async () => {
  responder([], [base]);
  render(<AvisoAyuda userId="yo" />);
  expect(await screen.findByText('Estás ayudando en «Zapas».')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', `/lives/${LIVE}/moderador`);
});

it('la franja no aparece sin nada pendiente ni consulta dentro de Lives', async () => {
  responder([], []);
  const { container, unmount } = render(<AvisoAyuda userId="yo" />);
  await waitFor(() => expect(rpc).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
  unmount();
  rpc.mockClear();
  ruta.valor = '/lives/ayudar';
  render(<AvisoAyuda userId="yo" />);
  await new Promise((listo) => setTimeout(listo, 20));
  expect(rpc).not.toHaveBeenCalled();
});

it('la página muestra el usuario para pasarle al vendedor cuando no hay invitaciones', async () => {
  cliente.valor = null;
  const mock = crearModeracionMock();
  for (const i of (await mock.misAyudas()).invitaciones) await mock.rechazar(i.invitacion_id);
  render(<PantallaAyudar userId={null} nombreUsuario="ayuda" />);
  expect(await screen.findByText('@ayuda')).toBeVisible();
});

it('la página permite aceptar y volver a entrar sin enlace', async () => {
  cliente.valor = null;
  await crearModeracionMock(true).gestionar(MOCK_LIVE_CASA, { tipo: 'usuario', nombreUsuario: 'diego',
    permisos: { puede_chat: true, puede_productos: false, puede_vendido: false } });
  const mock = crearModeracionMock();
  const mia = (await mock.misAyudas()).invitaciones.find((i) => i.live_id === MOCK_LIVE_CASA);
  if (!mia) throw Error('Falta la invitación');
  await mock.aceptar({ id: mia.invitacion_id });
  render(<PantallaAyudar userId={null} nombreUsuario="diego" />);
  expect(await screen.findByRole('link', { name: /Entrar a ayudar/ })).toHaveAttribute('href', `/lives/${MOCK_LIVE_CASA}/moderador`);
  expect(screen.getAllByRole('button', { name: 'Aceptar y entrar' }).length).toBeGreaterThan(0);
  fireEvent.click(screen.getAllByRole('button', { name: 'Rechazar' })[0]);
  expect(screen.getByRole('heading', { name: '¿Rechazar la invitación?' })).toBeInTheDocument();
});
