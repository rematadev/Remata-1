// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { authorizedFetch } from './authorized-fetch';

afterEach(() => vi.unstubAllGlobals());

it.each(['remata_pendiente', 'authenticated'])('solo acepta identidad de aplicación con el rol autorizado: %s', async role => {
  const remote = vi.fn().mockResolvedValue(Response.json({ id: 'fixture' }));
  vi.stubGlobal('fetch', remote);
  const jwt = `stub.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.stub`;
  const result = await authorizedFetch('https://auth.example/auth/v1/user', {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  expect(result.status).toBe(role === 'authenticated' ? 200 : 401);
  expect(remote).toHaveBeenCalledTimes(role === 'authenticated' ? 1 : 0);
});
