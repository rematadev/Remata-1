// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ rpc: vi.fn(), mandar: vi.fn(), crear: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('nodemailer', () => ({ createTransport: m.crear }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: () => ({ rpc: m.rpc }) }));

import { avisarApelaciones, correoActivo } from './enviar';

const WEB = 'https://web.test';
let registros: unknown[];

beforeEach(() => {
  vi.resetAllMocks();
  registros = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => void registros.push(a));
  vi.stubEnv('CORREO_USUARIO', 'remata@correo.example');
  vi.stubEnv('CORREO_CLAVE', 'abcd efgh');
  m.crear.mockReturnValue({ sendMail: m.mandar, close: () => {} });
  m.rpc.mockImplementation(async (fn: string) => ({
    data: fn === 'tomar_correos_apelacion' ? [{ id: 'a1', correo: 'rodri@correo.example' }, { id: 'a2', correo: 'ana@correo.example' }] : null,
    error: null,
  }));
});
afterEach(() => vi.unstubAllEnvs());

it.each(['CORREO_USUARIO', 'CORREO_CLAVE'])('sin %s no toma ni manda nada', async (variable) => {
  vi.stubEnv(variable, '');
  expect(correoActivo()).toBe(false);
  expect(await avisarApelaciones(WEB)).toEqual({ enviados: 0, falla: false });
  expect(m.rpc).not.toHaveBeenCalled();
});

it('avisa a cada persona con el enlace, y lo confirma', async () => {
  expect(await avisarApelaciones(WEB)).toEqual({ enviados: 2, falla: false });
  expect(m.crear).toHaveBeenCalledWith(expect.objectContaining({ auth: { user: 'remata@correo.example', pass: 'abcdefgh' } }));
  expect(m.mandar.mock.calls.map(([c]) => c.to.address)).toEqual(['rodri@correo.example', 'ana@correo.example']);
  expect(m.mandar.mock.calls[0][0].text).toContain('https://web.test/auth/cuenta-restringida');
  expect(m.rpc).toHaveBeenCalledWith('confirmar_correo_apelacion', { p_id: 'a1' });
});

it('si uno falla no lo confirma, manda el otro y no registra la dirección', async () => {
  m.mandar.mockRejectedValueOnce(new Error('rodri@correo.example no existe'));
  expect(await avisarApelaciones(WEB)).toEqual({ enviados: 1, falla: true });
  expect(m.rpc).not.toHaveBeenCalledWith('confirmar_correo_apelacion', { p_id: 'a1' });
  expect(JSON.stringify(registros)).not.toContain('rodri');
});

it('si la base no responde lo dice y no manda', async () => {
  m.rpc.mockRejectedValue(new Error('red'));
  expect(await avisarApelaciones(WEB)).toEqual({ enviados: 0, falla: true });
  expect(m.mandar).not.toHaveBeenCalled();
});
