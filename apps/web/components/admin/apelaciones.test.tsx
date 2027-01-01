import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ consultar: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock('@/lib/moderacion/acciones', () => ({ consultar: m.consultar }));
vi.mock('@/lib/evidencia/fuente', () => ({ evidenciaDelNavegador: () => null }));

import { DetalleApelacion, ListaApelaciones, type Apelacion } from './apelaciones';

const AHORA = Date.parse('2026-12-31T16:00:00Z');
const A: Apelacion = {
  id: 'a1', usuario_id: 'u1', nombre: 'Rodrigo Soliz', usuario: 'rodri', cuenta: 'en_revision',
  decision: { accion: 'en_revision', motivo: 'No encienden.', creado_en: '2026-12-29T18:20:00Z', por: 'Carlos Vaca', es_propia: false },
  texto: 'Los equipos funcionan.', fotos: [], creado_en: '2026-12-30T20:05:00Z',
  ventas: 18, reclamos: 3, verificada: true, anteriores: { revisiones: 0, cierres: 0 },
  estado: 'pendiente', respuesta: null, respondida_en: null, respondida_por: null,
  es_mi_respuesta: false, puede_responder: true, solo_dueno: false,
};
const ver = (cambios: Partial<Apelacion> = {}) => render(<DetalleApelacion apelacion={{ ...A, ...cambios }} ahora={AHORA} />);
const boton = (name: string) => screen.queryByRole('button', { name });
const escribir = (value: string) => fireEvent.change(screen.getByLabelText('Respuesta (obligatoria)'), { target: { value } });

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => { vi.resetAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(cleanup);

it('muestra las dos versiones y exige una respuesta', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  ver();
  expect(screen.getByText('No encienden.')).toBeTruthy();
  expect(screen.getByText('Los equipos funcionan.')).toBeTruthy();
  expect(screen.getByText('Ninguna')).toBeTruthy();
  fireEvent.click(boton('Habilitar la cuenta')!);
  fireEvent.click(boton('Sí, habilitar')!);
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(m.consultar).not.toHaveBeenCalled();
  escribir(' La factura es correcta. ');
  fireEvent.click(boton('Sí, habilitar')!);
  await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  expect(m.consultar).toHaveBeenCalledWith('responder_apelacion', { p_id: 'a1', p_habilitar: true, p_respuesta: 'La factura es correcta.' });
});

it('mantener manda la otra decisión y avisa si la tomó la misma persona', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  ver({ decision: { ...A.decision, es_propia: true } });
  fireEvent.click(boton('Mantener la decisión')!);
  expect(screen.getByText('Esta decisión la tomaste vos.')).toBeTruthy();
  escribir('Es de otro equipo.');
  fireEvent.click(boton('Sí, mantener')!);
  await waitFor(() => expect(m.consultar).toHaveBeenCalledWith('responder_apelacion', expect.objectContaining({ p_habilitar: false })));
});

it('sin respuesta del servidor no cierra ni borra lo escrito', async () => {
  m.consultar.mockRejectedValue(new Error('red'));
  ver();
  fireEvent.click(boton('Mantener la decisión')!);
  escribir('Es de otro equipo.');
  fireEvent.click(boton('Sí, mantener')!);
  expect((await screen.findByRole('alert')).textContent).toContain('No sabemos si llegó');
  expect(screen.getByLabelText<HTMLTextAreaElement>('Respuesta (obligatoria)').value).toBe('Es de otro equipo.');
});

it('si otra persona respondió antes lo dice y saca los botones', async () => {
  m.consultar.mockResolvedValue({ ok: false, codigo: 'YA_RESPONDIDA', error: 'Esta apelación ya tiene respuesta.' });
  const { rerender } = ver();
  fireEvent.click(boton('Mantener la decisión')!);
  escribir('Es de otro equipo.');
  fireEvent.click(boton('Sí, mantener')!);
  await screen.findByText('Esta apelación ya tiene respuesta.');
  rerender(<DetalleApelacion ahora={AHORA} apelacion={{
    ...A, cuenta: 'habilitada', estado: 'habilitada', puede_responder: false,
    respuesta: 'La factura es correcta.', respondida_por: 'Lucía Arnez', respondida_en: '2026-12-31T15:00:00Z',
  }} />);
  expect(screen.getByText('Lucía Arnez ya respondió esta apelación.')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(boton('Habilitar la cuenta')).toBeNull();
  expect(screen.getByText('La factura es correcta.')).toBeTruthy();
});

it('sin internet no actualiza la pantalla, para no perder lo escrito', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  m.consultar.mockRejectedValue(new Error('red'));
  ver();
  fireEvent.click(boton('Mantener la decisión')!);
  escribir('Es de otro equipo.');
  fireEvent.click(boton('Sí, mantener')!);
  expect((await screen.findByRole('alert')).textContent).toContain('No hay conexión');
  expect(m.refresh).not.toHaveBeenCalled();
});

it.each([
  ['la suya llegó', 'Es de otro equipo.', 0],
  ['ya había respondido otra cosa en otra pestaña', 'Fue un error.', 1],
])('si se pierde la confirmación: %s', async (_, respuesta, avisos) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  m.consultar.mockRejectedValue(new Error('red'));
  const { rerender } = ver();
  fireEvent.click(boton('Mantener la decisión')!);
  escribir('Es de otro equipo.');
  fireEvent.click(boton('Sí, mantener')!);
  await screen.findByRole('alert');
  rerender(<DetalleApelacion ahora={AHORA} apelacion={{ ...A, estado: 'mantenida', puede_responder: false, respuesta, respondida_por: 'Yo', es_mi_respuesta: true }} />);
  await waitFor(() => expect(screen.queryAllByText(/Tu respuesta no se envió/)).toHaveLength(avisos));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('una cuenta cerrada vista por un Moderador no tiene botones', () => {
  ver({ cuenta: 'baneada', decision: { ...A.decision, accion: 'baneada' }, puede_responder: false, solo_dueno: true });
  expect(screen.getByText('Cerrada')).toBeTruthy();
  expect(screen.getByText('Dueño')).toBeTruthy();
  expect(boton('Habilitar la cuenta')).toBeNull();
});

it('la lista dice cuánto espera cada una y marca la elegida', () => {
  render(<ListaApelaciones respondidas={false} id="a1" ahora={AHORA} filas={[
    { id: 'a1', nombre: 'Rodrigo Soliz', usuario: 'rodri', decision: 'en_revision', estado: 'pendiente', creado_en: '2026-12-31T13:00:00Z', respondida_en: null },
    { id: 'a2', nombre: null, usuario: null, decision: 'baneada', estado: 'pendiente', creado_en: '2026-12-31T15:00:00Z', respondida_en: null },
  ]} />);
  expect(screen.getByRole('link', { current: true }).getAttribute('href')).toBe('/admin/apelaciones?id=a1');
  expect(screen.getByText('@rodri · espera hace 3 h')).toBeTruthy();
  expect(screen.getByText('Cerrada')).toBeTruthy();
});
