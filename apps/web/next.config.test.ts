// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

async function patrones(url: string | undefined) {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
  vi.resetModules();
  const { default: config } = await import('./next.config');
  return config.images?.remotePatterns ?? [];
}
const RUTA = '/storage/v1/object/public/**';

afterEach(() => vi.unstubAllEnvs());

describe('next/image', () => {
  it.each([
    ['http://127.0.0.1:54321', { protocol: 'http', hostname: '127.0.0.1', port: '54321' }],
    ['https://api.remata.example/', { protocol: 'https', hostname: 'api.remata.example', port: '' }],
  ])('permite el host exacto de %s, solo en la ruta pública', async (url, esperado) => {
    const lista = await patrones(url);
    expect(lista).toHaveLength(3);
    expect(lista[2]).toEqual({ ...esperado, pathname: RUTA });
  });

  it.each([undefined, '', 'no es url', 'ftp://x.example', 'https://*.example.com'])(
    'con %o no agrega nada',
    async (url) => {
      expect(await patrones(url)).toHaveLength(2);
    },
  );
});
