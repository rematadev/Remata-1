import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_BYTES_FOTO } from './foto';
import { capturarCuadro, medidasDestino, prepararArchivo } from './imagen';

type Lienzo = { width: number; height: number };

function prepararLienzo(pesos: (lienzo: Lienzo, calidad: number) => number | null) {
  const pedidos: { ancho: number; alto: number; calidad: number; tipo: string }[] = [];
  const contexto = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contexto as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, listo, tipo, calidad) {
    pedidos.push({ ancho: this.width, alto: this.height, calidad: calidad as number, tipo: tipo! });
    const peso = pesos(this, calidad as number);
    listo(peso === null ? null : ({ type: 'image/jpeg', size: peso } as Blob));
  });
  return { pedidos, contexto };
}

function imagenDe(ancho: number, alto: number, falla = false) {
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
  vi.stubGlobal('Image', class {
    naturalWidth = ancho;
    naturalHeight = alto;
    onload: () => void = () => {};
    onerror: () => void = () => {};
    set src(_valor: string) {
      queueMicrotask(() => (falla ? this.onerror() : this.onload()));
    }
  });
}

const archivo = new File(['x'], 'IMG.HEIC', { type: 'image/heic' });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('medidasDestino', () => {
  it('limita el lado más largo a 1600 sin agrandar', () => {
    expect(medidasDestino(4000, 3000)).toEqual({ ancho: 1600, alto: 1200 });
    expect(medidasDestino(3000, 4000)).toEqual({ ancho: 1200, alto: 1600 });
    expect(medidasDestino(640, 480)).toEqual({ ancho: 640, alto: 480 });
    expect(medidasDestino(20000, 3)).toEqual({ ancho: 1600, alto: 1 });
  });
});

describe('prepararArchivo', () => {
  it('vuelve a codificar como JPEG sobre fondo blanco, aunque el original sea HEIC', async () => {
    imagenDe(4000, 3000);
    const { pedidos, contexto } = prepararLienzo(() => 1000);
    const salida = await prepararArchivo(archivo);
    expect(salida).toMatchObject({ ok: true, foto: { type: 'image/jpeg', size: 1000 } });
    expect(pedidos).toEqual([{ ancho: 1600, alto: 1200, calidad: 0.85, tipo: 'image/jpeg' }]);
    expect(contexto.fillRect).toHaveBeenCalledWith(0, 0, 1600, 1200);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('baja calidad y tamaño hasta quedar en 5 MB o menos', async () => {
    imagenDe(4000, 3000);
    const { pedidos } = prepararLienzo((l) => (l.width > 1200 ? MAX_BYTES_FOTO + 1 : MAX_BYTES_FOTO));
    expect(await prepararArchivo(archivo)).toMatchObject({ ok: true, foto: { size: MAX_BYTES_FOTO } });
    expect(pedidos.at(-1)).toMatchObject({ ancho: 1200, alto: 900 });
    expect(pedidos[1].calidad).toBeLessThan(pedidos[0].calidad);
  });

  it('si el navegador no puede leerla lo dice, sin devolver el original', async () => {
    imagenDe(0, 0, true);
    prepararLienzo(() => 1000);
    expect(await prepararArchivo(archivo)).toEqual({
      ok: false,
      error: 'Tu navegador no puede leer esta foto. Probá con otra en JPG o PNG, o sacale una captura de pantalla.',
    });
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('si el lienzo no puede codificar lo dice', async () => {
    imagenDe(100, 100);
    prepararLienzo(() => null);
    expect(await prepararArchivo(archivo)).toMatchObject({ ok: false });
  });
});

describe('capturarCuadro', () => {
  it('codifica el cuadro actual del video', async () => {
    const { pedidos } = prepararLienzo(() => 500);
    const video = { videoWidth: 480, videoHeight: 852 } as HTMLVideoElement;
    expect(await capturarCuadro(video)).toMatchObject({ ok: true });
    expect(pedidos[0]).toMatchObject({ ancho: 480, alto: 852 });
  });

  it('sin imagen todavía avisa', async () => {
    expect(await capturarCuadro({ videoWidth: 0, videoHeight: 0 } as HTMLVideoElement)).toEqual({
      ok: false,
      error: 'La cámara todavía no muestra imagen. Esperá un segundo y volvé a capturar.',
    });
  });
});
