import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Miembro } from '@/lib/admin/consultas';
import { Equipo } from './equipo';

const mocks = vi.hoisted(() => ({ buscar: vi.fn(), guardar: vi.fn(), quitar: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/admin/equipo', () => ({ buscarParaEquipo: mocks.buscar, guardarEnEquipo: mocks.guardar, quitarDelEquipo: mocks.quitar }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.guardar.mockResolvedValue({ ok: true });
  mocks.quitar.mockResolvedValue({ ok: true });
  mocks.buscar.mockResolvedValue({ ok: true, usuarios: [{ id: 'u3', nombre: 'Marisol Gutiérrez', usuario: 'marisol.g', en_equipo: false }] });
});
afterEach(cleanup);

const LUCIA: Miembro = { id: 'u1', nombre: 'Lucía Arnez', usuario: 'lucia', niveles: ['dueno'], desde: '2026-12-01', restringida: false };
const CARLOS: Miembro = { id: 'u2', nombre: 'Carlos Vaca', usuario: 'carlosv', niveles: ['moderador'], desde: '2026-12-02', restringida: false };
const ver = (miembros: Miembro[] | null = [LUCIA, CARLOS]) => render(<Equipo miembros={miembros} yo="u1" />);
const tocar = (nombre: string) => fireEvent.click(screen.getByRole('button', { name: nombre }));
const apretar = (nombre: string) => act(async () => tocar(nombre));
const escribir = (etiqueta: RegExp, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const casilla = (nombre: RegExp) => screen.getByRole('checkbox', { name: nombre }) as HTMLInputElement;
const alerta = () => within(screen.getByRole('dialog')).getByRole('alert').textContent;

async function elegirMarisol() {
  tocar('Agregar persona');
  escribir(/^Usuario/, 'mari');
  await apretar('Buscar');
  tocar('Elegir a Marisol');
}

describe('equipo', () => {
  it('lista con niveles y no deja tocar al único Dueño', () => {
    ver();
    const filas = screen.getAllByRole('listitem');
    expect(filas[0].textContent).toContain('(vos)');
    expect(filas[0].textContent).toContain('Sos el único Dueño. Nombrá otro antes de cambiar o quitar este.');
    expect(within(filas[0]).getAllByRole('button').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect(filas[1].textContent).toContain('Moderador de Remata');
    expect(within(filas[1]).getAllByRole('button').every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('con otro Dueño activo se puede; uno suspendido no cuenta', () => {
    const otro: Miembro = { ...CARLOS, niveles: ['dueno'] };
    const { rerender } = ver([LUCIA, otro]);
    expect((screen.getByRole('button', { name: 'Quitar a Lucía Arnez del equipo' }) as HTMLButtonElement).disabled).toBe(false);
    rerender(<Equipo miembros={[LUCIA, { ...otro, restringida: true }]} yo="u1" />);
    expect((screen.getByRole('button', { name: 'Quitar a Lucía Arnez del equipo' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Cuenta suspendida')).toBeTruthy();
  });

  it('agrega buscando por usuario, con Moderador y Pagos a la vez', async () => {
    ver();
    await elegirMarisol();
    expect(mocks.buscar).toHaveBeenCalledWith('mari');
    fireEvent.click(casilla(/Moderador de Remata/));
    fireEvent.click(casilla(/Pagos y soporte/));
    escribir(/Motivo/, '  Cuida los lives  ');
    await apretar('Agregar al equipo');
    expect(mocks.guardar).toHaveBeenCalledWith('u3', ['moderador', 'pagos'], 'Cuida los lives');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Agregamos a Marisol al equipo.');
  });

  it('Dueño va solo', async () => {
    ver();
    await elegirMarisol();
    fireEvent.click(casilla(/Moderador de Remata/));
    fireEvent.click(casilla(/^Dueño/));
    expect(casilla(/Moderador de Remata/).checked).toBe(false);
    fireEvent.click(casilla(/Pagos y soporte/));
    expect(casilla(/^Dueño/).checked).toBe(false);
  });

  it('pide nivel y motivo antes de mandar', async () => {
    ver();
    await elegirMarisol();
    await apretar('Agregar al equipo');
    expect(alerta()).toBe('Elegí al menos un nivel.');
    fireEvent.click(casilla(/Pagos y soporte/));
    escribir(/Motivo/, '   ');
    await apretar('Agregar al equipo');
    expect(alerta()).toBe('Escribí el motivo antes de seguir.');
    expect((screen.getByLabelText(/Motivo/) as HTMLTextAreaElement).maxLength).toBe(500);
    expect(mocks.guardar).not.toHaveBeenCalled();
  });

  it('no ofrece a quien ya está y avisa si no hay nadie', async () => {
    ver();
    mocks.buscar.mockResolvedValueOnce({ ok: true, usuarios: [{ id: 'u2', nombre: 'Carlos Vaca', usuario: 'carlosv', en_equipo: true }] });
    tocar('Agregar persona');
    escribir(/^Usuario/, 'carlos');
    await apretar('Buscar');
    expect(screen.getByRole('dialog').textContent).toContain('Ya está en el equipo');
    expect(screen.queryByRole('button', { name: /^Elegir/ })).toBeNull();
    mocks.buscar.mockResolvedValueOnce({ ok: true, usuarios: [] });
    await apretar('Buscar');
    expect(screen.getByRole('dialog').textContent).toContain('No encontramos ningún usuario que empiece así.');
    mocks.buscar.mockRejectedValueOnce(new Error('red'));
    await apretar('Buscar');
    expect(alerta()).toBe('No pudimos buscar. Intentá de nuevo.');
  });

  it('cambia el nivel con el actual ya marcado', async () => {
    ver();
    tocar('Cambiar nivel de Carlos Vaca');
    expect(casilla(/Moderador de Remata/).checked).toBe(true);
    fireEvent.click(casilla(/Pagos y soporte/));
    escribir(/Motivo/, 'Ayuda con pagos');
    await apretar('Guardar cambios');
    expect(mocks.guardar).toHaveBeenCalledWith('u2', ['moderador', 'pagos'], 'Ayuda con pagos');
  });

  it('quita con motivo y deja el foco en el título', async () => {
    ver();
    tocar('Quitar a Carlos Vaca del equipo');
    escribir(/Motivo/, 'Ya no trabaja');
    await apretar('Quitar del equipo');
    expect(mocks.quitar).toHaveBeenCalledWith('u2', 'Ya no trabaja');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Equipo' })));
  });

  it('si falla muestra el error y no pierde lo escrito', async () => {
    mocks.quitar.mockResolvedValue({ ok: false, error: 'Tiene que quedar al menos un Dueño. Nombrá otro antes.' });
    ver();
    tocar('Quitar a Carlos Vaca del equipo');
    escribir(/Motivo/, 'Ya no trabaja');
    await apretar('Quitar del equipo');
    expect(alerta()).toBe('Tiene que quedar al menos un Dueño. Nombrá otro antes.');
    expect((screen.getByLabelText(/Motivo/) as HTMLTextAreaElement).value).toBe('Ya no trabaja');
  });

  it('si no se sabe si llegó, refresca la lista', async () => {
    mocks.quitar.mockRejectedValue(new Error('red'));
    ver();
    tocar('Quitar a Carlos Vaca del equipo');
    escribir(/Motivo/, 'x');
    await apretar('Quitar del equipo');
    expect(alerta()).toContain('No sabemos si se guardó.');
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('un doble toque no manda dos veces', async () => {
    let responder!: (r: { ok: true }) => void;
    mocks.quitar.mockReturnValue(new Promise((r) => { responder = r; }));
    ver();
    tocar('Quitar a Carlos Vaca del equipo');
    escribir(/Motivo/, 'x');
    const form = screen.getByLabelText(/Motivo/).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mocks.quitar).toHaveBeenCalledTimes(1);
    await act(async () => responder({ ok: true }));
  });

  it('si no se pudo cargar ofrece reintentar', () => {
    ver(null);
    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar el equipo.');
    tocar('Reintentar');
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
