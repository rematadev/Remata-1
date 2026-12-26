import { cleanup, render, screen } from '@testing-library/react';
import jsQR from 'jsqr';
import { afterEach, describe, expect, it } from 'vitest';
import { pintarQr, QrPago } from './qr';

afterEach(cleanup);

const CONTENIDO = 'REMATA-SIMULADO:sim-0123456789abcdef0123456789abcdef';
type Rect = [number, number, number, number, boolean];

function leer(rects: Rect[], lado: number) {
  const pixeles = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (const [x, y, w, h, oscuro] of rects) {
    for (let f = y; f < y + h; f += 1) for (let c = x; c < x + w; c += 1) pixeles.fill(oscuro ? 0 : 255, (f * lado + c) * 4, (f * lado + c) * 4 + 3);
  }
  return jsQR(pixeles, lado, lado)?.data;
}

describe('dibujo del QR', () => {
  it('en pantalla es un SVG con nombre que un lector de QR entiende', () => {
    render(<QrPago contenido={CONTENIDO} />);
    const svg = screen.getByRole('img', { name: 'Código QR para pagar' });
    const [desde, , ancho] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(desde).toBe(-4);
    const escala = 4;
    const rects: Rect[] = [...svg.querySelector('path')!.getAttribute('d')!.matchAll(/M(\d+) (\d+)h1v1h-1z/g)]
      .map((m) => [(Number(m[1]) + 4) * escala, (Number(m[2]) + 4) * escala, escala, escala, true]);
    expect(leer(rects, ancho! * escala)).toBe(CONTENIDO);
  });

  it('la imagen descargada es nítida, con margen blanco y legible', () => {
    const rects: Rect[] = [];
    const lienzo = { width: 0, height: 0 };
    const contexto = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) { rects.push([x, y, w, h, this.fillStyle === '#000000']); },
    };
    pintarQr({ ...lienzo, getContext: () => contexto } as unknown as HTMLCanvasElement, CONTENIDO);
    const [fondo, ...modulos] = rects;
    const lado = fondo![2];
    expect(fondo).toEqual([0, 0, lado, lado, false]);
    expect(lado).toBeGreaterThanOrEqual(512);
    const escala = modulos[0]![2];
    expect(Number.isInteger(escala)).toBe(true);
    expect(Math.min(...modulos.map((r) => Math.min(r[0], r[1])))).toBe(4 * escala);
    expect(Math.max(...modulos.map((r) => r[0] + r[2]))).toBe(lado - 4 * escala);
    expect(leer(rects, lado)).toBe(CONTENIDO);
  });
});
