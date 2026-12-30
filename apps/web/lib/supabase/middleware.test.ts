// @vitest-environment node
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/shared', () => ({
  SUPABASE_URL: 'https://remata-test.example', SUPABASE_ANON_KEY: 'fixture', hasSupabaseEnv: () => true
}));

import { middleware } from '@/middleware';
import { refreshAuthSession } from './middleware';

const AUTH = 'sb-remata-test-auth-token';
const MARKER = 'remata-sesion-temporal';

function sesion(role: string) {
  const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url');
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  return `base64-${parte({
    access_token: `${parte({ alg: 'HS256' })}.${parte({ role, sub: 'u', exp: expires_at })}.firma`,
    refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at, user: { id: 'u' },
  })}`;
}

function pedido(cookie: string, ruta = '/subastas') {
  return new NextRequest(`https://remata.example${ruta}`, cookie ? { headers: { cookie } } : undefined);
}

function borradas(response: NextResponse) {
  return response.headers.getSetCookie().filter((value) => /^[^=]+=;.*Max-Age=0/i.test(value)).map((value) => value.split('=')[0]).sort();
}

function auth(respuesta: () => Promise<Response>) {
  const remoto = vi.fn(respuesta);
  vi.stubGlobal('fetch', remoto);
  return remoto;
}

afterEach(() => vi.unstubAllGlobals());

it.each(['remata_pendiente', 'remata_alta'])('removes a stuck %s session, its chunks and the temporary marker without calling Auth', async (role) => {
  const remoto = auth(async () => Response.json({}));
  const valor = sesion(role);
  const request = pedido(`${AUTH}.0=${valor.slice(0, 40)}; ${AUTH}.1=${valor.slice(40)}; ${MARKER}=1; otra=queda`);
  const resultado = await refreshAuthSession(request, NextResponse.next());

  expect(resultado.hasSession).toBe(false);
  expect(borradas(resultado.response)).toEqual([MARKER, `${AUTH}.0`, `${AUTH}.1`].sort());
  expect(request.cookies.get(`${AUTH}.0`)?.value).toBe('');
  expect(request.cookies.get(`${AUTH}.1`)?.value).toBe('');
  expect(request.cookies.get('otra')?.value).toBe('queda');
  // Next uses this header so cookies() sees the removal while rendering this same request.
  expect(resultado.response.headers.get('x-middleware-set-cookie')).toContain(`${AUTH}.0=;`);
  expect(remoto).not.toHaveBeenCalled();
});

it.each([
  ['answers', async () => Response.json({ id: 'u' })],
  ['is unreachable', async () => { throw new TypeError('fetch failed'); }],
])('keeps an authenticated session when Auth %s', async (_caso, respuesta) => {
  auth(respuesta);
  const request = pedido(`${AUTH}=${sesion('authenticated')}`);
  const resultado = await refreshAuthSession(request, NextResponse.next());

  expect(resultado.response.headers.getSetCookie()).toEqual([]);
  expect(request.cookies.get(AUTH)?.value).toBeTruthy();
});

it('does not touch a visitor without a session', async () => {
  const remoto = auth(async () => Response.json({}));
  const resultado = await refreshAuthSession(pedido(`${MARKER}=1`), NextResponse.next());

  expect(resultado.hasSession).toBe(false);
  expect(resultado.response.headers.getSetCookie()).toEqual([]);
  expect(remoto).not.toHaveBeenCalled();
});

it('keeps the deletion cookies on the redirect to /auth', async () => {
  auth(async () => Response.json({}));
  const respuesta = await middleware(pedido(`${AUTH}=${sesion('remata_pendiente')}`, '/perfil'));

  expect(respuesta.headers.get('location')).toBe('https://remata.example/auth?redirect=%2Fperfil');
  expect(borradas(respuesta)).toEqual([AUTH]);
});
