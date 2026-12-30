import { describe, expect, it } from 'vitest';
import { DEFAULT_AUTH_REDIRECT, resolveAuthRedirect } from './resolve-auth-redirect';

const ID = '3f2b8c1e-9a4d-4f6b-8e21-5c7d9a0b1e2f';

describe('volver a una orden o al estudio después de ingresar', () => {
  it.each([`/ordenes/${ID}`, `/ordenes/live/${ID}`, '/lives/ayudar', '/lives/estudio', `/lives/estudio/${ID}`])('acepta %s', (destino) => {
    expect(resolveAuthRedirect(destino)).toBe(destino);
  });

  it.each([
    '/ordenes',
    '/ordenes/no-es-un-uuid',
    `/ordenes/${ID}/../../admin`,
    `/ordenes/live/${ID}/x`,
    `/ordenes/otra/${ID}`,
    `//ordenes/${ID}`,
    '/lives/estudio/../../admin',
    '/lives/estudiox',
    '/lives/ayudar/otra',
    `/lives/${ID}/estudio`,
  ])('rechaza %s', (destino) => {
    expect(resolveAuthRedirect(destino)).toBe(DEFAULT_AUTH_REDIRECT);
  });
});
