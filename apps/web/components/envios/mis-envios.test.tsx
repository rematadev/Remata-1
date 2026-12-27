import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { leer, llamar } = vi.hoisted(() => ({ leer: vi.fn(), llamar: vi.fn() }));
vi.mock('@/lib/envios/leer', () => ({ leerEnvios: leer }));
vi.mock('@/lib/entrega/rpc', () => ({ llamar }));

import { MisEnvios } from './mis-envios';

const direccion = () => screen.getByLabelText('¿Dónde retira Yango?') as HTMLInputElement;
async function abrir() {
  render(<MisEnvios usuarioId="u1" />);
  await screen.findByRole('button', { name: 'Guardar' });
}

beforeEach(() => { leer.mockResolvedValue(null); llamar.mockResolvedValue({ ok: true, data: {} }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('MisEnvios', () => {
  it('guarda lo cargado y avisa que lo agendado no cambia', async () => {
    await abrir();
    fireEvent.change(direccion(), { target: { value: ' Av. San Martín 455 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeTruthy();
    expect(await screen.findByText(/Las entregas ya agendadas no cambian/)).toBeTruthy();
    expect(llamar).toHaveBeenCalledWith('guardar_envios', {
      p_direccion_retiro: 'Av. San Martín 455', p_paga: 'comprador', p_retiro_en_persona: false,
      p_franjas: [1, 2, 3, 4, 5].map((dia) => ({ dia, desde: 18, hasta: 21 })),
    });
  });

  it('muestra el error junto a lo que hay que corregir y no llama a la base', async () => {
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar otros días u horas' }));
    fireEvent.click(screen.getAllByLabelText('Lunes')[1]);
    fireEvent.change(screen.getAllByLabelText('Desde')[1], { target: { value: '20' } });
    fireEvent.change(screen.getAllByLabelText('Hasta')[1], { target: { value: '22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(direccion().getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Se superpone con otro bloque el mismo día.')).toBeTruthy();
    expect(llamar).not.toHaveBeenCalled();
  });

  it('carga lo guardado y muestra el rechazo de la base junto a su campo', async () => {
    leer.mockResolvedValue({ direccion: 'Calle 1', paga: 'vendedor', retiro: true, bloques: [{ dias: [6], desde: 9, hasta: 12 }] });
    llamar.mockResolvedValue({ ok: false, codigo: 'DIRECCION_INVALIDA', mensaje: 'Escribí la dirección de retiro.' });
    await abrir();
    expect(direccion().value).toBe('Calle 1');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Escribí la dirección de retiro.')).toBeTruthy();
    expect(direccion().getAttribute('aria-invalid')).toBe('true');
  });

  it('si no se puede leer no deja pisar lo guardado', async () => {
    leer.mockRejectedValue(new Error('lectura'));
    render(<MisEnvios usuarioId="u1" />);
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });
});
