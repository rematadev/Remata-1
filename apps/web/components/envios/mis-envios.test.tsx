import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { leer, llamar } = vi.hoisted(() => ({ leer: vi.fn(), llamar: vi.fn() }));
vi.mock('@/lib/envios/leer', () => ({ leerMisPuntos: leer }));
vi.mock('@/lib/entrega/rpc', () => ({ llamar }));

import { MisEntregas } from './mis-envios';

const boton = (name: string) => screen.getByRole('button', { name });
const lugar = (i = 0) => screen.getAllByLabelText('Lugar')[i] as HTMLInputElement;
async function abrir() {
  render(<MisEntregas usuarioId="u1" />);
  await screen.findByRole('button', { name: 'Guardar' });
}

beforeEach(() => { leer.mockResolvedValue([]); llamar.mockResolvedValue({ ok: true, data: {} }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('MisEntregas', () => {
  it('avisa que es público, agrega un punto y lo guarda', async () => {
    await abrir();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mis entregas');
    expect(screen.getByText('Esto lo ve cualquiera antes de comprar. Usá un punto de encuentro, no tu casa.')).toBeTruthy();
    expect(screen.getByText('Si no cargás nada, quien compra te escribe por WhatsApp.')).toBeTruthy();
    fireEvent.click(boton('Agregar punto'));
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '2' } });
    fireEvent.change(lugar(), { target: { value: ' Plaza 24 de Septiembre ' } });
    fireEvent.click(boton('Guardar'));
    expect(await screen.findByText('Guardado. Las entregas ya elegidas no cambian.')).toBeTruthy();
    expect(llamar).toHaveBeenCalledWith('guardar_puntos_entrega', { p_puntos: [{ dia: 2, desde: 10, hasta: 12, lugar: 'Plaza 24 de Septiembre' }] });
  });

  it('saca un punto y puede guardar la lista vacía', async () => {
    leer.mockResolvedValue([{ dia: 1, desde: 9, hasta: 11, lugar: 'Mercado Los Pozos' }]);
    await abrir();
    expect(lugar().value).toBe('Mercado Los Pozos');
    fireEvent.click(boton('Sacar punto 1'));
    fireEvent.click(boton('Guardar'));
    await vi.waitFor(() => expect(llamar).toHaveBeenCalledWith('guardar_puntos_entrega', { p_puntos: [] }));
  });

  it('marca lo que está mal y no llama a la base; muestra el rechazo de la base', async () => {
    await abrir();
    fireEvent.click(boton('Agregar punto'));
    fireEvent.click(boton('Guardar'));
    expect(screen.getByText('Escribí el lugar, entre 5 y 120 letras.')).toBeTruthy();
    expect(lugar().getAttribute('aria-invalid')).toBe('true');
    expect(llamar).not.toHaveBeenCalled();
    llamar.mockResolvedValue({ ok: false, codigo: 'PUNTOS_REPETIDOS', mensaje: 'Hay puntos repetidos.' });
    fireEvent.change(lugar(), { target: { value: 'Plaza central' } });
    fireEvent.click(boton('Guardar'));
    expect(await screen.findByText('Hay puntos repetidos.')).toBeTruthy();
  });

  it('si no se puede leer no deja pisar lo guardado', async () => {
    leer.mockRejectedValue(new Error('lectura'));
    render(<MisEntregas usuarioId="u1" />);
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });
});
