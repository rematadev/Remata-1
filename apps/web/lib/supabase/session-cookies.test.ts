import { NextRequest, NextResponse } from 'next/server';
import { parseCookieHeader, serializeCookieHeader, type CookieMethodsBrowser, type CookieMethodsServerDeprecated, type CookieOptions } from '@supabase/ssr';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { server, browser, cookies } = vi.hoisted(() => ({ server: vi.fn(), browser: vi.fn(), cookies: vi.fn() }));
vi.mock('next/headers', () => ({ cookies }));
vi.mock('@supabase/ssr', async (original) => ({
  ...await original<typeof import('@supabase/ssr')>(),
  createServerClient: server,
  createBrowserClient: browser
}));
vi.mock('@/lib/supabase/shared', () => ({
  SUPABASE_URL: 'https://remata-test.example', SUPABASE_ANON_KEY: 'fixture', hasSupabaseEnv: () => true
}));

import { createBrowserSupabaseClient } from './client';
import { refreshAuthSession } from './middleware';
import { createServerSupabaseClient } from './server';

const AUTH = 'sb-remata-test-auth-token';
const MARKER = 'remata-sesion-temporal';
const OPTIONS: CookieOptions = { path: '/', sameSite: 'lax', maxAge: 3600, expires: new Date('2099-01-01T00:00:00Z') };
const URL = 'https://remata.example';

function sdk({ cookies: adapter = {
  getAll: () => parseCookieHeader(document.cookie),
  setAll: (batch) => {
    for (const { name, value, options } of batch) document.cookie = serializeCookieHeader(name, value, options);
  }
} }: { cookies?: CookieMethodsBrowser | CookieMethodsServerDeprecated } = {}) {
  return {
    realtime: { disconnect: vi.fn() },
    auth: {
      async getUser() {
        const name = `${AUTH}.0`;
        const sesion = 'getAll' in adapter ? (await adapter.getAll())?.find((cookie) => cookie.name === name)?.value : await adapter.get(name);
        if (!sesion) return { data: { user: null } };
        const batch = [
          { name: `${AUTH}.9`, value: '', options: { ...OPTIONS, maxAge: 0, expires: new Date(0) } },
          { name: `${AUTH}.0`, value: 'renewed', options: OPTIONS },
          { name: 'another-cookie', value: 'unmodified-options', options: OPTIONS }
        ];
        if ('getAll' in adapter) await adapter.setAll(batch);
        else for (const { name, value, options } of batch) {
          if (value) await adapter.set?.(name, value, options);
          else await adapter.remove?.(name, options);
        }
        return { data: { user: { id: sesion } } };
      }
    }
  };
}

function browserCookies(during: () => Promise<unknown>) {
  return (async () => {
    const setter = vi.spyOn(document, 'cookie', 'set');
    try {
      await during();
      return setter.mock.calls.map(([value]) => value);
    } finally {
      setter.mockRestore();
    }
  })();
}

afterEach(() => {
  for (const { name } of parseCookieHeader(document.cookie)) {
    document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
  vi.resetAllMocks();
});

describe.each(['browser', 'server', 'middleware'] as const)('%s refresh', (runtime) => {
  it.each([true, false])('preserves the cookie lifetime choice (session marker: %s)', async (marked) => {
    const initial = [`${AUTH}.0=old`, `${AUTH}.9=stale`, 'remembered-device=unrelated'];
    if (marked) initial.push(`${MARKER}=1`);
    let writes: string[];
    if (runtime === 'browser') {
      for (const pair of initial) document.cookie = `${pair}; Path=/`;
      browser.mockImplementation((_url, _key, options) => sdk(options));
      writes = await browserCookies(async () => {
        const result = await createBrowserSupabaseClient()?.auth.getUser();
        expect(result?.data.user?.id).toBe('old');
      });
      expect(document.cookie).toContain(`${AUTH}.0=renewed`);
      expect(document.cookie).not.toContain(`${AUTH}.9`);
      expect(document.cookie).toContain('remembered-device=unrelated');
    } else {
      server.mockImplementation((_url, _key, options) => sdk(options));
      const request = new NextRequest(URL, { headers: { cookie: initial.join('; ') } });
      const response = NextResponse.next();
      if (runtime === 'server') {
        cookies.mockResolvedValue({
          get: request.cookies.get.bind(request.cookies), getAll: request.cookies.getAll.bind(request.cookies),
          set: response.cookies.set.bind(response.cookies)
        });
        const result = await (await createServerSupabaseClient())?.auth.getUser();
        expect(result?.data.user?.id).toBe('old');
      } else {
        expect(await refreshAuthSession(request, response)).toMatchObject({ hasSession: true, response });
        expect(request.cookies.get(`${AUTH}.0`)?.value).toBe('renewed');
        expect(request.cookies.get('remembered-device')?.value).toBe('unrelated');
      }
      writes = response.headers.getSetCookie();
    }
    expect(writes).toHaveLength(3);
    const renewed = writes.find((value) => value.startsWith(`${AUTH}.0=renewed;`));
    expect(renewed).toMatch(/;\s*Path=\/(?:;|$)/i);
    expect(renewed).toMatch(/SameSite=Lax/i);
    if (marked) expect(renewed).not.toMatch(/(?:Max-Age|Expires)=/i);
    else {
      expect(renewed).toMatch(/Max-Age=3600/i);
      expect(renewed).toMatch(/Expires=/i);
    }
    expect(writes.find((value) => value.startsWith(`${AUTH}.9=;`))).toMatch(/Max-Age=0/i);
    const unrelated = writes.find((value) => value.startsWith('another-cookie='));
    expect(unrelated).toMatch(/Max-Age=3600/i);
    expect(unrelated).toMatch(/Expires=/i);
  });
});
