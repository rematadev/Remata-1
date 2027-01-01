import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ consultar: vi.fn(), subir: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, refresh: m.refresh }) }));
vi.mock('@/lib/moderacion/acciones', () => ({ consultar: m.consultar }));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: async () => new Blob(['x']) }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ storage: { from: () => ({ upload: m.subir }) } }) }));

import { FormularioApelar } from './apelar';

const TEXTO = 'Los equipos funcionan, mando la factura.';
const campo = () => screen.getByLabelText<HTMLTextAreaElement>('¿Por qué creés que es un error?');
const mandar = () => fireEvent.submit(campo().closest('form')!);
const ruta = /^u1\/[0-9a-f-]{36}\.jpg$/;

beforeEach(() => {
  vi.resetAllMocks();
  m.subir.mockResolvedValue({ error: null });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<FormularioApelar usuarioId="u1" decisionId={7} volver="/volver" />);
});
afterEach(cleanup);

async function conFoto() {
  fireEvent.change(screen.getByLabelText('Galería: Foto'), { target: { files: [new File(['x'], 'a.png')] } });
  await screen.findByAltText('Foto 1');
}

it('pide al menos 20 letras antes de mandar nada', () => {
  fireEvent.change(campo(), { target: { value: 'No fui yo' } });
  mandar();
  expect(screen.getByRole('alert').textContent).toContain('al menos 20');
  expect(document.activeElement).toBe(campo());
  expect(m.consultar).not.toHaveBeenCalled();
});

it('manda el texto y la foto una sola vez, y muestra cómo quedó', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  await conFoto();
  fireEvent.change(campo(), { target: { value: ` ${TEXTO} ` } });
  mandar();
  mandar();
  await waitFor(() => expect(m.replace).toHaveBeenCalledWith('/volver'));
  expect(m.consultar).toHaveBeenCalledTimes(1);
  expect(m.consultar).toHaveBeenCalledWith('enviar_apelacion', { p_decision_id: 7, p_texto: TEXTO, p_fotos: [expect.stringMatching(ruta)], p_correo: null });
});

it('sin conexión conserva lo escrito, y al reintentar no sube la foto otra vez', async () => {
  m.consultar.mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce({ ok: false, codigo: 'YA_APELADA', error: 'Ya apelaste esta decisión.' });
  await conFoto();
  fireEvent.change(campo(), { target: { value: TEXTO } });
  mandar();
  expect((await screen.findByRole('alert')).textContent).toContain('No se envió');
  expect(campo().value).toBe(TEXTO);
  // La primera sí había llegado: el segundo intento lo descubre.
  mandar();
  await waitFor(() => expect(m.replace).toHaveBeenCalled());
  expect(m.subir).toHaveBeenCalledTimes(1);
});

it('sin envío de correos no lo pide; si se puede, viene puesto el suyo y se manda', async () => {
  expect(screen.queryByLabelText(/Correo para avisarte/)).toBeNull();
  cleanup();
  m.consultar.mockResolvedValue({ ok: true });
  render(<FormularioApelar usuarioId="u1" decisionId={7} volver="/volver" correo="rodri@correo.example" />);
  const correo = screen.getByLabelText<HTMLInputElement>(/Correo para avisarte/);
  expect(correo.value).toBe('rodri@correo.example');
  fireEvent.change(campo(), { target: { value: TEXTO } });
  fireEvent.change(correo, { target: { value: 'rodri@correo' } });
  mandar();
  expect(screen.getByRole('alert').textContent).toContain('Revisá el correo');
  expect(document.activeElement).toBe(correo);
  expect(m.consultar).not.toHaveBeenCalled();
  fireEvent.change(correo, { target: { value: ' otra@correo.example ' } });
  mandar();
  await waitFor(() => expect(m.consultar).toHaveBeenCalledWith('enviar_apelacion', expect.objectContaining({ p_correo: 'otra@correo.example' })));
});

it('si no sube la foto no manda la apelación', async () => {
  m.subir.mockResolvedValue({ error: { message: 'Llegaste al límite de fotos por hoy.' } });
  await conFoto();
  fireEvent.change(campo(), { target: { value: TEXTO } });
  mandar();
  expect((await screen.findByRole('alert')).textContent).toBe('Llegaste al límite de fotos por hoy.');
  expect(m.consultar).not.toHaveBeenCalled();
});

it('si cambió la decisión actualiza la página y conserva lo escrito', async () => {
  m.consultar.mockResolvedValue({ ok: false, codigo: 'DECISION_CAMBIO', error: 'Hubo otra decisión sobre tu cuenta. Leela antes de apelar.' });
  fireEvent.change(campo(), { target: { value: TEXTO } });
  mandar();
  await screen.findByRole('alert');
  expect(m.refresh).toHaveBeenCalled();
  expect(m.replace).not.toHaveBeenCalled();
  expect(campo().value).toBe(TEXTO);
});
