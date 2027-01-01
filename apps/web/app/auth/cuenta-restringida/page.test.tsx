import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  hayBase: true,
  usuario: { id: 'u' } as object | null,
  habilitada: { data: false as boolean | null, error: null as object | null },
  situacion: { data: null as unknown, error: null as object | null },
}));

vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); } }));
vi.mock('@/lib/auth/actions/sign-out', () => ({ signOut: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => estado.hayBase ? {
    auth: { getUser: async () => ({ data: { user: estado.usuario }, error: null }) },
    rpc: async (nombre: string) => (nombre === 'mi_situacion_remata' ? estado.situacion : estado.habilitada),
  } : null,
}));

import Page from './page';

const abrir = async (redirect?: string) => render(await Page({ searchParams: Promise.resolve({ redirect }) }));
const situacion = (cuenta: string, accion = cuenta) => ({
  data: { ok: true, cuenta: { estado: cuenta, accion, motivo: 'Avisos repetidos.', desde: '2026-12-31T18:00:00Z' }, equipo: null },
  error: null,
});

beforeEach(() => {
  estado.hayBase = true;
  estado.usuario = { id: 'u' };
  estado.habilitada = { data: false, error: null };
  estado.situacion = situacion('en_revision');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('cuenta restringida', () => {
  it.each([
    ['en_revision', 'Tu cuenta está en revisión'],
    ['baneada', 'Tu cuenta fue cerrada'],
  ])('en estado %s muestra el motivo y las dos salidas', async (cuenta, titulo) => {
    estado.situacion = situacion(cuenta);
    await abrir('/perfil');
    expect(screen.getByRole('heading', { name: titulo })).toBeTruthy();
    expect(screen.getByText('Avisos repetidos.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver subastas' }).getAttribute('href')).toBe('/subastas');
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy();
    expect(screen.queryByText(/Escribir a Remata/)).toBeNull();
  });

  it('sin poder leer el motivo muestra la pantalla sin él', async () => {
    estado.situacion = { data: null, error: { message: 'x' } };
    await abrir();
    expect(screen.getByRole('heading', { name: 'Tu cuenta está suspendida' })).toBeTruthy();
    expect(screen.queryByText('Motivo que escribió Remata')).toBeNull();
  });

  it('no muestra el motivo de otra acción', async () => {
    estado.situacion = situacion('en_revision', 'reactivar');
    await abrir();
    expect(screen.queryByText('Avisos repetidos.')).toBeNull();
  });

  it('si no se puede verificar no dice que está restringida y deja reintentar', async () => {
    estado.habilitada = { data: null, error: { message: 'x' } };
    await abrir('/perfil');
    expect(screen.getByRole('heading', { name: 'No pudimos comprobar tu cuenta' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reintentar' }).getAttribute('href')).toBe('/auth/cuenta-restringida?redirect=%2Fperfil');
    expect(screen.queryByText(/suspendida|en revisión/)).toBeNull();
  });

  it.each([
    ['/mis-subastas?tab=todas', '/mis-subastas?tab=todas'],
    [undefined, '/'],
    ['https://malo.example', '/'],
    ['//malo.example', '/'],
    ['/auth/cuenta-restringida', '/'],
  ])('una cuenta habilitada sale hacia su destino (%s)', async (pedido, destino) => {
    estado.habilitada = { data: true, error: null };
    await expect(abrir(pedido)).rejects.toThrow(new RegExp(`^${destino.replace('?', '\\?')}$`));
  });

  it('sin sesión va a entrar, y en modo muestra sigue de largo', async () => {
    estado.usuario = null;
    await expect(abrir('/perfil')).rejects.toThrow('/auth?redirect=%2Fperfil');
    estado.hayBase = false;
    await expect(abrir('/perfil')).rejects.toThrow(/^\/perfil$/);
  });
});
