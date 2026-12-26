import { describe, expect, it, vi } from 'vitest';
import { MAX_BYTES_FOTO_REVISION, prepararFoto } from './imagen';
import type { Imagen } from './leer-qr';

const peso = (size: number) => ({ type: 'image/jpeg', size }) as Blob;
const imagen = (jpg: Imagen['jpg'], ancho = 4000, alto = 3000): Imagen => ({ ancho, alto, pixeles: () => null, jpg });

describe('prepararFoto', () => {
	it('recodifica a JPG con letras legibles, sin agrandar', async () => {
		const jpg = vi.fn().mockResolvedValue(peso(900));
		await prepararFoto(new Blob(['x']), async () => imagen(jpg));
		expect(jpg).toHaveBeenCalledWith({ ancho: 2400, alto: 1800 }, 0.9);
		await prepararFoto(new Blob(['x']), async () => imagen(jpg, 800, 600));
		expect(jpg).toHaveBeenLastCalledWith({ ancho: 800, alto: 600 }, 0.9);
	});

	it('achica hasta entrar en 5 MB, pero nunca por debajo de 1600 px', async () => {
		const jpg = vi.fn().mockResolvedValue(peso(MAX_BYTES_FOTO_REVISION + 1));
		await expect(prepararFoto(new Blob(['x']), async () => imagen(jpg))).resolves.toBeNull();
		expect(Math.min(...jpg.mock.calls.map(([d]) => d.ancho))).toBe(1600);
	});

	it('devuelve null si el archivo no se puede leer', async () => {
		await expect(prepararFoto(new Blob(['x']), async () => null)).resolves.toBeNull();
	});
});
