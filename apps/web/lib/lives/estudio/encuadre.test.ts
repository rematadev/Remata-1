import { describe, expect, it } from 'vitest';
import { encuadrar } from './encuadre';

const lienzo = { width: 480, height: 852 };

describe('encuadre vertical 9:16', () => {
  it('recorta los costados de una cámara apaisada y llena el alto', () => {
    const e = encuadrar(1280, 720, lienzo);
    expect(e).toEqual({ index: 0, x: -517, y: 0, width: 1515, height: 852 });
  });
  it('llena el lienzo con una cámara ya vertical', () => {
    expect(encuadrar(480, 852, lienzo)).toEqual({ index: 0, x: 0, y: 0, width: 480, height: 852 });
  });
  it('sin medidas todavía usa el lienzo entero', () => {
    expect(encuadrar(0, 0, lienzo)).toEqual({ index: 0, x: 0, y: 0, width: 480, height: 852 });
  });
});
