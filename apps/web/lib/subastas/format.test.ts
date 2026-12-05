import { describe, expect, it } from 'vitest';
import { formatPrecio, formatPrecioCentavos } from './format';

describe('formatPrecioCentavos', () => {
  it('muestra centavos cuando el monto no es entero', () => {
    expect(formatPrecioCentavos(52.5)).toBe(`Bs ${(52.5).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    expect(formatPrecioCentavos(8.64)).toContain('8');
    expect(formatPrecioCentavos(8.64)).toMatch(/64$/);
  });

  it('muestra montos enteros sin decimales, igual que formatPrecio', () => {
    expect(formatPrecioCentavos(147)).toBe(formatPrecio(147));
    expect(formatPrecioCentavos(2100)).toBe(formatPrecio(2100));
  });
});

describe('formatPrecio (sin cambios)', () => {
  it('sigue redondeando a Bs enteros', () => {
    expect(formatPrecio(150)).toBe('Bs 150');
    expect(formatPrecio(52.4)).toBe('Bs 52');
  });
});
