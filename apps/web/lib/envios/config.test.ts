import { describe, expect, it } from 'vitest';
import { aBloques, aFranjas, validarEnvios, type ConfigEnvios } from './config';

const config = (cambios: Partial<ConfigEnvios> = {}): ConfigEnvios => ({
  direccion: 'Av. San Martín 455', paga: 'comprador', retiro: false,
  bloques: [{ dias: [1, 2], desde: 18, hasta: 21 }], ...cambios,
});

describe('validarEnvios', () => {
  it('una configuración correcta no tiene errores', () => {
    expect(validarEnvios(config())).toBeNull();
  });

  it('dirección de 1 a 200 caracteres sin contar espacios de los bordes', () => {
    expect(validarEnvios(config({ direccion: '   ' }))?.direccion).toBeTruthy();
    expect(validarEnvios(config({ direccion: 'a'.repeat(201) }))?.direccion).toBeTruthy();
    expect(validarEnvios(config({ direccion: ` ${'a'.repeat(200)} ` }))).toBeNull();
  });

  it('cada bloque necesita días y un desde anterior al hasta', () => {
    expect(validarEnvios(config({ bloques: [{ dias: [], desde: 18, hasta: 21 }] }))?.bloques[0]).toBe('Elegí al menos un día.');
    expect(validarEnvios(config({ bloques: [{ dias: [1], desde: 21, hasta: 21 }] }))?.bloques[0])
      .toBe('“Hasta” tiene que ser después de “Desde”.');
  });

  it('no deja superponer bloques del mismo día; los contiguos valen', () => {
    const dos = (desde: number, dia = 2) => config({
      bloques: [{ dias: [1, 2], desde: 9, hasta: 12 }, { dias: [dia], desde, hasta: 15 }],
    });
    expect(validarEnvios(dos(11))?.bloques[1]).toBe('Se superpone con otro bloque el mismo día.');
    expect(validarEnvios(dos(12))).toBeNull();
    expect(validarEnvios(dos(11, 3))).toBeNull();
  });

  it('hasta 21 horarios en total', () => {
    const todos = [1, 2, 3, 4, 5, 6, 7];
    const bloques = [9, 12, 15].map((desde) => ({ dias: todos, desde, hasta: desde + 2 }));
    expect(validarEnvios(config({ bloques }))).toBeNull();
    expect(validarEnvios(config({ bloques: [...bloques, { dias: [1], desde: 20, hasta: 22 }] }))?.general).toContain('21');
  });
});

describe('franjas y bloques', () => {
  it('agrupa por horario y vuelve a las mismas franjas', () => {
    const franjas = [{ dia: 1, desde: 18, hasta: 21 }, { dia: 2, desde: 18, hasta: 21 }, { dia: 6, desde: 9, hasta: 12 }];
    const bloques = aBloques(franjas);
    expect(bloques).toEqual([{ dias: [1, 2], desde: 18, hasta: 21 }, { dias: [6], desde: 9, hasta: 12 }]);
    expect(aFranjas(bloques)).toEqual(franjas);
  });
});
