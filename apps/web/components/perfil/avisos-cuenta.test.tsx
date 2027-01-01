import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AvisosCuenta } from './avisos-cuenta';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const situacion = (accion: string) => ({
  data: {
    ok: true, cuenta: { estado: 'habilitada', accion: null, motivo: null, desde: null },
    equipo: { niveles: [], accion, motivo: 'Cambio de tareas.', desde: '2026-12-31T18:00:00Z' },
  },
  error: null,
});

it.each([
  ['equipo_sumado', 'Te sumaron al equipo de Remata.'],
  ['equipo_cambiado', 'Cambiaron tus permisos en el equipo de Remata.'],
  ['equipo_quitado', 'Te quitaron del equipo de Remata.'],
])('avisa %s con el motivo', async (accion, texto) => {
  rpc.mockResolvedValueOnce(situacion(accion));
  render(await AvisosCuenta());
  expect(screen.getByText(texto)).toBeTruthy();
  expect(screen.getByText(/Cambio de tareas/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entendido' })).toBeTruthy();
});

it('avisa que aceptaron su apelación, con la respuesta: quien solo compra no entra a Mis subastas', async () => {
  rpc.mockResolvedValueOnce({
    data: { ok: true, cuenta: { estado: 'habilitada', accion: 'reactivar', motivo: 'Fue un error nuestro.', desde: '2026-12-31T18:00:00Z' }, equipo: null },
    error: null,
  }).mockResolvedValueOnce({
    data: {
      ok: true, decision_id: null, accion: null, motivo: null, puede_apelar: false,
      apelacion: { estado: 'habilitada', texto: 'x', fotos: [], creado_en: '2026-12-31T17:00:00Z', respuesta: 'x', respondida_en: null },
    },
    error: null,
  });
  render(await AvisosCuenta());
  expect(screen.getByText('Aceptamos tu apelación. Tu cuenta está habilitada otra vez.')).toBeTruthy();
  expect(screen.getByText('Respuesta de Remata: “Fue un error nuestro.”')).toBeTruthy();
});

it('si no se puede leer no muestra nada', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  rpc.mockRejectedValueOnce(new TypeError('fetch failed'));
  expect(render(await AvisosCuenta()).container.textContent).toBe('');
});
