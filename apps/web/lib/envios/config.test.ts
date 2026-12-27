import { describe, expect, it } from 'vitest';
import { lineaEntrega, puntoTexto, validarPuntos, type PuntoEntrega } from './config';

const punto = (cambios: Partial<PuntoEntrega> = {}): PuntoEntrega =>
  ({ dia: 6, desde: 10, hasta: 12, lugar: 'Plaza 24 de Septiembre', ...cambios });

describe('validarPuntos', () => {
  it('la lista vacía y una correcta valen', () => {
    expect(validarPuntos([])).toBeNull();
    expect(validarPuntos([punto(), punto({ dia: 1 })])).toBeNull();
  });

  it('lugar de 5 a 120 caracteres sin contar los bordes', () => {
    expect(validarPuntos([punto({ lugar: '  abcd  ' })])?.puntos[0]).toContain('entre 5 y 120');
    expect(validarPuntos([punto({ lugar: 'a'.repeat(121) })])).not.toBeNull();
    expect(validarPuntos([punto({ lugar: ` ${'a'.repeat(120)} ` })])).toBeNull();
  });

  it('desde antes del hasta, sin repetidos y hasta 14', () => {
    expect(validarPuntos([punto({ desde: 12 })])?.puntos[0]).toBe('“Hasta” tiene que ser después de “Desde”.');
    expect(validarPuntos([punto(), punto({ lugar: ' Plaza 24 de Septiembre ' })])?.puntos[1]).toBe('Ese punto ya está cargado.');
    const quince = Array.from({ length: 15 }, (_, i) => punto({ lugar: `Lugar ${i}` }));
    expect(validarPuntos(quince)?.general).toContain('14');
  });
});

describe('textos', () => {
  it('un punto y la línea corta, con cuántos más hay', () => {
    expect(puntoTexto(punto())).toBe('Sábado, de 10:00 a 12:00');
    expect(lineaEntrega([punto()])).toBe('Entrega: sáb 10 a 12 · Plaza 24 de Septiembre');
    expect(lineaEntrega([punto(), punto({ dia: 1 }), punto({ dia: 2 })])).toBe('Entrega: sáb 10 a 12 · Plaza 24 de Septiembre y 2 más');
    expect(lineaEntrega([])).toBe('Coordinan la entrega por WhatsApp');
  });
});
