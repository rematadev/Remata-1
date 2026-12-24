import { describe, expect, it } from 'vitest';
import { DEFAULT_AUTH_REDIRECT, isAllowedAuthRedirect, resolveAuthRedirect } from './resolve-auth-redirect';

const ID = '3f2b8c1e-9a4d-4f6b-8e21-5c7d9a0b1e2f';

describe('volver a un live después de ingresar', () => {
  it.each(['/lives', `/lives/${ID}`, `/lives/${ID.toUpperCase()}`])('acepta %s', (destino) => {
    expect(isAllowedAuthRedirect(destino)).toBe(true);
    expect(resolveAuthRedirect(destino)).toBe(destino);
  });

  it.each([
    '//evil.com',
    'https://evil.com/lives',
    '/lives/../admin',
    '/lives%2f..%2fadmin',
    '/lives\\evil.com',
    '/livesevil',
    '/lives//evil.com',
    '/lives/',
    `/lives/${ID}/../admin`,
    `/lives/${ID}/x`,
    '/lives/no-es-un-uuid',
    `//lives/${ID}`,
  ])('rechaza %s', (destino) => {
    expect(isAllowedAuthRedirect(destino)).toBe(false);
    expect(resolveAuthRedirect(destino)).toBe(DEFAULT_AUTH_REDIRECT);
  });

  it.each(['/perfil', '/mis-subastas', '/mis-ordenes/1', '/publicar?x=1', '/vender/algo'])(
    'conserva el destino existente %s',
    (destino) => {
      expect(resolveAuthRedirect(destino)).toBe(destino);
    },
  );

  it.each(['/subastas/1', '/admin', '/perfilx', '//perfil'])('sigue rechazando %s', (destino) => {
    expect(resolveAuthRedirect(destino)).toBe(DEFAULT_AUTH_REDIRECT);
  });
});
