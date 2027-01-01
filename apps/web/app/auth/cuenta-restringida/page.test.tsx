import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  hayBase: true,
  conCorreo: false,
  usuario: { id: 'u' } as object | null,
  habilitada: { data: false as boolean | null, error: null as object | null },
  situacion: { data: null as unknown, error: null as object | null },
  mia: { data: null as unknown, error: null as object | null },
}));

vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); }, useRouter: () => ({}) }));
vi.mock('@/lib/evidencia/fuente', () => ({ evidenciaDelNavegador: () => null }));
vi.mock('@/lib/correo/enviar', () => ({ correoActivo: () => estado.conCorreo }));
vi.mock('@/lib/auth/actions/sign-out', () => ({ signOut: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => estado.hayBase ? {
    auth: { getUser: async () => ({ data: { user: estado.usuario }, error: null }) },
    rpc: async (nombre: string) => ({ mi_situacion_remata: estado.situacion, mi_apelacion: estado.mia }[nombre] ?? estado.habilitada),
  } : null,
}));

import Page from './page';

const abrir = async (redirect?: string, apelar?: string) => render(await Page({ searchParams: Promise.resolve({ redirect, apelar }) }));
const mia = (apelacion: object | null = null) => ({
  data: {
    ok: true, decision_id: 7, accion: 'en_revision', motivo: 'Avisos repetidos.', puede_apelar: !apelacion,
    apelacion: apelacion && { texto: 'Los equipos funcionan.', fotos: [], creado_en: '2026-12-31T20:05:00Z', respuesta: null, respondida_en: null, ...apelacion },
  },
  error: null,
});
const situacion = (cuenta: string, accion = cuenta) => ({
  data: { ok: true, cuenta: { estado: cuenta, accion, motivo: 'Avisos repetidos.', desde: '2026-12-31T18:00:00Z' }, equipo: null },
  error: null,
});

beforeEach(() => {
  estado.hayBase = true;
  estado.conCorreo = false;
  estado.usuario = { id: 'u' };
  estado.habilitada = { data: false, error: null };
  estado.situacion = situacion('en_revision');
  estado.mia = mia();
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
    expect(screen.getByRole('link', { name: 'Apelar' }).getAttribute('href')).toBe('/auth/cuenta-restringida?redirect=%2Fperfil&apelar=1');
  });

  it('el formulario muestra el motivo de lo que se apela y vuelve atrás', async () => {
    await abrir('/perfil', '1');
    expect(screen.getByRole('heading', { name: 'Apelar la decisión' })).toBeTruthy();
    expect(screen.getByText('Avisos repetidos.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver' }).getAttribute('href')).toBe('/auth/cuenta-restringida?redirect=%2Fperfil');
  });

  it('ya enviada: espera respuesta, sin volver a mostrar el formulario', async () => {
    estado.mia = mia({ estado: 'pendiente' });
    await abrir(undefined, '1');
    expect(screen.getByRole('heading', { name: 'Recibimos tu apelación' })).toBeTruthy();
    expect(screen.getByText('Los equipos funcionan.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Apelar' })).toBeNull();
  });

  it('no aceptada: muestra la respuesta y el motivo, sin Apelar', async () => {
    estado.mia = mia({ estado: 'mantenida', respuesta: 'La factura es de otro equipo.', respondida_en: '2026-12-31T22:20:00Z' });
    await abrir();
    expect(screen.getByRole('heading', { name: 'Tu cuenta sigue en revisión' })).toBeTruthy();
    expect(screen.getByText('La factura es de otro equipo.')).toBeTruthy();
    expect(screen.getByText('Avisos repetidos.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Apelar' })).toBeNull();
  });

  it('aceptada: muestra la respuesta y sigue a donde iba', async () => {
    estado.habilitada = { data: true, error: null };
    estado.mia = mia({ estado: 'habilitada', respuesta: 'Fue un error nuestro.' });
    await abrir('/perfil');
    expect(screen.getByRole('heading', { name: 'Aceptamos tu apelación' })).toBeTruthy();
    expect(screen.getByText('Fue un error nuestro.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continuar' }).getAttribute('href')).toBe('/perfil');
  });

  it('si no se puede leer la apelación lo dice y no ofrece apelar', async () => {
    estado.mia = { data: null, error: { message: 'x' } };
    await abrir(undefined, '1');
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tu apelación');
    expect(screen.queryByRole('link', { name: 'Apelar' })).toBeNull();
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

it('solo habla del correo cuando Remata puede mandarlo', async () => {
  estado.situacion = situacion('en_revision');
  estado.mia = mia();
  await abrir(undefined, '1');
  expect(screen.queryByLabelText(/Correo para avisarte/)).toBeNull();
  cleanup();
  estado.conCorreo = true;
  await abrir(undefined, '1');
  expect(screen.getByLabelText<HTMLInputElement>(/Correo para avisarte/).value).toBe('');
  cleanup();
  estado.mia = mia({ estado: 'pendiente', correo: 'rodri@correo.example' });
  await abrir();
  expect(screen.getByText(/También te avisamos a rodri@correo.example/)).toBeTruthy();
  cleanup();
  estado.conCorreo = false;
  await abrir();
  expect(screen.queryByText(/rodri@correo.example/)).toBeNull();
});
