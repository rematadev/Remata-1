import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aprobarSesionLogin } from './aprobar-sesion-login';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: () => ({ rpc }) }));

const id = '477e5d9d-a893-4094-8896-71b5be708232';
const sesion = '25f00af6-346b-4da1-9b6d-679bf93b48cf';
const claims = { sub: id, session_id: sesion, role: 'remata_pendiente' };
const resultado = (datos: Partial<typeof claims>) => ({ data: { claims: datos }, error: null });

function preparar() {
  const getClaims = vi.fn().mockResolvedValueOnce(resultado(claims))
    .mockResolvedValue(resultado({ ...claims, role: 'authenticated' }));
  const refreshSession = vi.fn().mockResolvedValue({ data: { session: { access_token: 'renovado' } }, error: null });
  return { auth: { getClaims, refreshSession } };
}

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
});

describe('aprobarSesionLogin', () => {
  it('aprueba solo la sesión de la cuenta verificada y exige renovar sus permisos', async () => {
    const cliente = preparar();
    expect(await aprobarSesionLogin(cliente, id)).toBe(true);
    expect(rpc).toHaveBeenCalledWith('aprobar_sesion_login', { p_usuario_id: id, p_sesion_id: sesion });
    expect(cliente.auth.refreshSession).toHaveBeenCalledOnce();
    expect(cliente.auth.getClaims).toHaveBeenLastCalledWith('renovado');
  });

  it('no autoriza una sesión de otra cuenta', async () => {
    expect(await aprobarSesionLogin(preparar(), 'otro')).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('no renueva si el servidor rechaza la aprobación', async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const cliente = preparar();
    expect(await aprobarSesionLogin(cliente, id)).toBe(false);
    expect(cliente.auth.refreshSession).not.toHaveBeenCalled();
  });

  it.each([claims, { ...claims, role: 'authenticated', session_id: 'otra' }])(
    'no publica si la renovación no habilita la misma sesión: %j', async (renovada) => {
      const cliente = preparar();
      cliente.auth.getClaims.mockResolvedValue(resultado(renovada));
      expect(await aprobarSesionLogin(cliente, id)).toBe(false);
    },
  );
});
