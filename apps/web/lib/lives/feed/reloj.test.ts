import { describe, expect, it } from 'vitest';
import { crearReloj, formatoCuenta } from './reloj';

describe('reloj del servidor', () => {
  it('ignora un reloj de dispositivo mal puesto y sus cambios', () => {
    let pared = 5_000_000; // el dispositivo atrasa
    let mono = 100;
    const reloj = crearReloj({ pared: () => pared, monotonico: () => mono });
    reloj.ajustar(9_000_000);
    mono += 2_000;
    pared = 1; // el usuario cambia la hora
    expect(reloj.ahora()).toBe(9_002_000);
  });

  it('compensa la mitad del viaje de la respuesta', () => {
    const reloj = crearReloj({ pared: () => 0, monotonico: () => 0 });
    reloj.ajustar(10_000, 400);
    expect(reloj.ahora()).toBe(10_200);
  });

  it('formatea la cuenta hacia abajo hasta 0:00', () => {
    expect(formatoCuenta(900_000)).toBe('15:00');
    expect(formatoCuenta(61_200)).toBe('1:02');
    expect(formatoCuenta(-5)).toBe('0:00');
  });
});
