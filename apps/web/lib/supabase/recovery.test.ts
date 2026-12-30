// @vitest-environment node
import { NextResponse } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { createRecoveryClient, publicarRecuperacion } from './recovery';
import { createServerSupabaseClient } from './server';

const { cookies, aprobar } = vi.hoisted(() => ({ cookies: vi.fn(), aprobar: vi.fn() }));
vi.mock('next/headers', () => ({ cookies }));
vi.mock('@/lib/auth/aprobar-sesion-login', () => ({ aprobarSesionLogin: aprobar }));
vi.mock('./shared', () => ({
  SUPABASE_URL: 'https://fixture.example', SUPABASE_ANON_KEY: 'fixture', hasSupabaseEnv: () => true,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const casos = [[false, false], [true, false], [false, true], [true, true]];
it.each(casos)('aísla la recuperación y limpia sus cookies (aprobada: %s, sesión previa: %s)', async (aprobada, sesionPrevia) => {
  const jar = NextResponse.next().cookies;
  cookies.mockResolvedValue(jar);
  const encoded = (object: object) => Buffer.from(JSON.stringify(object)).toString('base64url');
  const crearSesion = (id: string) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const claims = { sub: id, role: 'authenticated', exp };
    return {
      access_token: `${encoded({ alg: 'HS256' })}.${encoded(claims)}.Zml4dHVyZQ`,
      refresh_token: 'fixture', expires_in: 3600, expires_at: exp, token_type: 'bearer', user: { id },
    };
  };
  const session = crearSesion('recuperacion');
  const previa = crearSesion('navegacion');
  const cookie = 'sb-fixture-auth-token';
  const marker = 'remata-sesion-temporal';
  if (sesionPrevia) {
    jar.set(cookie, `base64-${encoded(previa)}`, { path: '/' });
    jar.set(marker, '1', { path: '/', sameSite: 'lax' });
  }
  const cookiesDeNavegacion = () => jar.getAll().filter(c => c.name !== 'remata-recuperacion');
  const antes = cookiesDeNavegacion();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/verify')) return Response.json(session);
    if (url.endsWith('/user')) {
      const auth = new Headers(init?.headers).get('authorization');
      if (auth === `Bearer ${session.access_token}`) return Response.json(session.user);
      if (auth === `Bearer ${previa.access_token}` && init?.method === 'GET') return Response.json(previa.user);
    }
    throw new Error('Unexpected call');
  });
  const usuarioNavegando = async () => (await (await createServerSupabaseClient())!.auth.getUser()).data.user;
  const recovery = (await createRecoveryClient())!;
  if (sesionPrevia) expect((await recovery.auth.getUser()).data.user).toBeNull();
  const otp = await recovery.auth.verifyOtp({ phone: '+59170000000', token: '000000', type: 'sms' });
  expect(otp.error).toBeNull();
  expect(jar.get('remata-recuperacion')).toMatchObject({ path: '/auth', httpOnly: true, maxAge: 600 });
  expect(cookiesDeNavegacion()).toEqual(antes);
  const usuarioAnterior = sesionPrevia ? previa.user : null;
  expect(await usuarioNavegando()).toEqual(usuarioAnterior);
  const next = (await createRecoveryClient())!;
  expect((await next.auth.getUser()).data.user).toEqual(session.user);
  expect((await next.auth.updateUser({ password: 'Nueva#Clave1' })).error).toBeNull();
  expect(cookiesDeNavegacion()).toEqual(antes);
  aprobar.mockResolvedValue(aprobada);
  expect(await publicarRecuperacion(next, session.user.id)).toBe(aprobada);
  expect(jar.get('remata-recuperacion')).toMatchObject({ value: '', maxAge: 0, path: '/auth' });
  expect(jar.has(cookie)).toBe(aprobada || sesionPrevia);
  expect(jar.has(marker)).toBe(aprobada || sesionPrevia);
  if (!aprobada) expect(cookiesDeNavegacion()).toEqual(antes);
  expect(await usuarioNavegando()).toEqual(aprobada ? session.user : usuarioAnterior);
});
