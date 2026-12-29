import { describe, expect, it } from 'vitest';
import { fechaBolivia } from './fechas';

describe('fechaBolivia', () => {
  it('escribe la hora y el día de La Paz sin importar la zona del equipo', () => {
    expect(fechaBolivia('2026-12-30T02:30:00Z', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })).toBe('22:30');
    expect(fechaBolivia('2026-12-30T02:30:00Z', { day: 'numeric' })).toBe('29');
  });
});
