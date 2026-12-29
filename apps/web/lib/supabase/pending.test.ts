// @vitest-environment node
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';

const { cookies, hasSupabaseEnv } = vi.hoisted(() => ({ cookies: vi.fn(), hasSupabaseEnv: vi.fn() }));
vi.mock('next/headers', () => ({ cookies }));
vi.mock('@/lib/supabase/shared', () => ({
  SUPABASE_URL: 'https://remata-test.example', SUPABASE_ANON_KEY: 'fixture', hasSupabaseEnv
}));

import { createPendingSupabaseClient } from './pending';
import { createServerSupabaseClient } from './server';

const AUTH = 'sb-remata-test-auth-token';
const MARKER = 'remata-sesion-temporal';
const PASSWORD = 'synthetic-fixture-password';
const credentials = { phone: '59170000000', password: PASSWORD };

function prepare(mantener?: boolean) {
  hasSupabaseEnv.mockReturnValue(true);
  const entries = [`${AUTH}=old`, `${AUTH}.9=obsolete`, `${AUTH}.other=untouched`, 'device-token=unrelated'];
  if (mantener) entries.push(`${MARKER}=1`);
  const request = new NextRequest('https://remata.example', { headers: { cookie: entries.join('; ') } });
  const response = NextResponse.next();
  const getAll = vi.fn(() => request.cookies.getAll());
  cookies.mockResolvedValue({ getAll, set: response.cookies.set.bind(response.cookies) });
  return { request, response, getAll };
}

function authFixture({ reject = false, chunked = false } = {}) {
  const fetch = vi.fn(async (url: string) => {
    expect(url).toBe('https://remata-test.example/auth/v1/token?grant_type=password');
    return reject
      ? Response.json({ msg: 'Invalid login credentials' }, { status: 400 })
      : Response.json({
        access_token: 'fixture-access-token', refresh_token: 'fixture-refresh-token',
        token_type: 'bearer', expires_in: 3600,
        user: { id: 'new-user', app_metadata: { padding: chunked ? 'x'.repeat(3500) : '' } }
      });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('returns null without Supabase and leaves the request untouched', async () => {
  hasSupabaseEnv.mockReturnValue(false);
  expect(await createPendingSupabaseClient()).toBeNull();
  expect(cookies).not.toHaveBeenCalled();
});

it('cannot see ambient auth, and a rejected password cannot publish or clear cookies', async () => {
  const { request, response, getAll } = prepare();
  const original = request.headers.get('cookie');
  const fetch = authFixture({ reject: true });
  const pending = (await createPendingSupabaseClient())!;
  expect((await pending.client.auth.getSession()).data.session).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  const { data, error } = await pending.client.auth.signInWithPassword(credentials);
  expect(data.session).toBeNull();
  expect(error?.message).toBe('Invalid login credentials');
  expect(getAll).not.toHaveBeenCalled();
  pending.commit(false);
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(request.headers.get('cookie')).toBe(original);
});

it.each([false, true])('publishes an SSR-readable session only on commit (keep: %s)', async (mantener) => {
  const { request, response, getAll } = prepare(mantener);
  const fetch = authFixture({ chunked: mantener });
  const pending = (await createPendingSupabaseClient())!;
  expect((await pending.client.auth.signInWithPassword(credentials)).data.user?.id).toBe('new-user');
  const independent = (await createPendingSupabaseClient())!;
  expect((await independent.client.auth.getSession()).data.session).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(getAll).not.toHaveBeenCalled();
  expect(response.headers.getSetCookie()).toEqual([]);

  pending.commit(mantener);
  const actual = response.cookies.getAll();
  const names = mantener ? [AUTH, `${AUTH}.0`, `${AUTH}.1`, `${AUTH}.9`, MARKER] : [AUTH, `${AUTH}.9`, MARKER];
  expect(actual.map(({ name }) => name).sort()).toEqual(names.sort());
  expect(response.cookies.get(`${AUTH}.9`)).toMatchObject({ value: '', maxAge: 0 });
  const setCookie = response.headers.getSetCookie();
  if (mantener) {
    expect(response.cookies.get(AUTH)).toMatchObject({ value: '', maxAge: 0 });
    expect(response.cookies.get(MARKER)).toMatchObject({ value: '', maxAge: 0 });
    expect(setCookie.find((value) => value.startsWith(`${AUTH}.0=`))).toMatch(/Max-Age=[1-9]/i);
  } else {
    expect(response.cookies.get(MARKER)).toMatchObject({ value: '1', path: '/', sameSite: 'lax' });
    for (const name of [AUTH, MARKER]) {
      expect(setCookie.find((value) => value.startsWith(`${name}=`))).not.toMatch(/(?:Max-Age|Expires)=/i);
    }
  }
  expect(setCookie.join(';')).not.toContain(PASSWORD);

  for (const { name, value, maxAge } of actual) {
    if (maxAge === 0) request.cookies.delete(name);
    else request.cookies.set(name, value);
  }
  expect(request.cookies.get('device-token')?.value).toBe('unrelated');
  expect(request.cookies.get(`${AUTH}.other`)?.value).toBe('untouched');
  const client = (await createServerSupabaseClient())!;
  expect((await client.auth.getSession()).data.session?.user.id).toBe('new-user');
  expect(fetch).toHaveBeenCalledTimes(1);
});
