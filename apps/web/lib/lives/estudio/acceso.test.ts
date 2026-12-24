import { afterEach, describe, expect, it, vi } from 'vitest';
import { accesoEstudio } from './acceso';

const estado = vi.hoisted(() => ({ cliente: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => estado.cliente }));

type Caso = { user?: unknown; authError?: unknown; perfil?: unknown; habilitada?: unknown };
function conCliente({ user = { id: 'u', phone_confirmed_at: 'x' }, authError = null, perfil = { id: 'u' }, habilitada = true }: Caso) {
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: perfil, error: null }) };
  estado.cliente = {
    auth: { getUser: async () => ({ data: { user: authError ? null : user }, error: authError }) },
    from: () => consulta,
    rpc: async () => ({ data: habilitada, error: null }),
  };
}

afterEach(() => vi.unstubAllEnvs());

describe('acceso al estudio', () => {
  it.each([
    ['una cuenta verificada', {}, { tipo: 'listo', userId: 'u' }],
    ['sin sesión', { user: null }, { tipo: 'sin_sesion' }],
    ['sesión ausente según Auth', { authError: { name: 'AuthSessionMissingError' } }, { tipo: 'sin_sesion' }],
    ['Auth caído', { authError: { name: 'AuthRetryableFetchError' } }, { tipo: 'error' }],
    ['celular sin verificar', { user: { id: 'u' } }, { tipo: 'sin_celular' }],
    ['sin celular ni perfil', { user: { id: 'u' }, perfil: null }, { tipo: 'sin_celular' }],
    ['sin perfil', { perfil: null }, { tipo: 'sin_perfil' }],
    ['cuenta restringida', { habilitada: false }, { tipo: 'restringida' }],
  ])('%s', async (_nombre, caso, esperado) => {
    conCliente(caso);
    expect(await accesoEstudio()).toEqual(esperado);
  });

  it('sin Supabase usa muestra en desarrollo y error en producción', async () => {
    estado.cliente = null;
    expect(await accesoEstudio()).toEqual({ tipo: 'listo', userId: null });
    vi.stubEnv('NODE_ENV', 'production');
    expect(await accesoEstudio()).toEqual({ tipo: 'error' });
  });
});
