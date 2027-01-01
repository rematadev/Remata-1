import { expect, it } from 'vitest';
import { cuando } from './cuando';

it('dice la hora de Bolivia, sin depender de la zona del equipo', () => {
  const ahora = Date.parse('2027-01-01T01:00:00Z');
  expect(cuando('2027-01-01T00:12:00Z', ahora)).toBe('hoy a las 20:12');
  expect(cuando('2026-11-03T14:05:00Z', ahora)).toBe('el 3 de noviembre a las 10:05');
});
