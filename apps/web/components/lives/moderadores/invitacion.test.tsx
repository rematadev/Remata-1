import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CASOS_INVITACION_MOCK } from '@/lib/lives/moderadores/mock';
import { TOKEN_SESION } from '@/lib/lives/moderadores/modelo';
import { InvitacionPorEnlace } from './invitacion';

vi.mock('@/lib/lives/moderadores/invitacion-actions', () => ({ verInvitacionLive: vi.fn(), aceptarInvitacionLive: vi.fn() }));

afterEach(() => {
  sessionStorage.removeItem(TOKEN_SESION);
  history.replaceState(null, '', '/');
});

it('abrir otro enlace en la misma pestaña reemplaza la invitación y quita el fragmento de la URL', async () => {
  history.replaceState(null, '', `/lives/invitacion#${CASOS_INVITACION_MOCK.usada}`);
  render(<InvitacionPorEnlace acceso="listo" mock />);
  await screen.findByRole('heading', { name: 'Este enlace ya se usó' });
  expect(location.hash).toBe('');
  act(() => {
    history.pushState(null, '', `/lives/invitacion#${CASOS_INVITACION_MOCK.anulada}`);
    window.dispatchEvent(new Event('hashchange'));
  });
  await screen.findByRole('heading', { name: 'Valeria anuló este enlace' });
  expect(location.hash).toBe('');
  expect(screen.queryByRole('heading', { name: 'Este enlace ya se usó' })).not.toBeInTheDocument();
});
