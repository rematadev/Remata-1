import qrcode from 'qrcode-generator';
import { describe, expect, it, vi } from 'vitest';
import { buscarQr, prepararQr, type Imagen } from './leer-qr';

/** Una captura blanca de ancho x alto con el QR en (x, y), leída sin canvas. */
function captura(contenido: string | null, ancho: number, alto: number, x = 0, y = 0, modulo = 6): Imagen {
	const qr = qrcode(0, 'M');
	if (contenido) {
		qr.addData(contenido);
		qr.make();
	}
	const n = contenido ? qr.getModuleCount() : 0;
	const oscuro = (px: number, py: number) => {
		const c = Math.floor((px - x) / modulo);
		const f = Math.floor((py - y) / modulo);
		return c >= 0 && f >= 0 && c < n && f < n && qr.isDark(f, c);
	};
	return {
		ancho,
		alto,
		pixeles(recorte, destino) {
			const datos = new Uint8ClampedArray(destino.ancho * destino.alto * 4).fill(255);
			for (let j = 0; j < destino.alto; j++) {
				for (let i = 0; i < destino.ancho; i++) {
					const px = recorte.x + Math.floor(((i + 0.5) * recorte.ancho) / destino.ancho);
					const py = recorte.y + Math.floor(((j + 0.5) * recorte.alto) / destino.alto);
					if (oscuro(px, py)) datos.fill(0, (j * destino.ancho + i) * 4, (j * destino.ancho + i) * 4 + 3);
				}
			}
			return datos;
		},
		jpg: async () => new Blob(['jpg'], { type: 'image/jpeg' }),
	};
}

const CONTENIDO = '00020101021126180014bo.banco.ejemplo5303068580 2BO6304ABCD';

describe('lectura del QR', () => {
	it('lee un QR chico en una captura alta con mucho alrededor', async () => {
		await expect(buscarQr(captura(CONTENIDO, 1080, 2400, 700, 1900, 5))).resolves.toBe(CONTENIDO);
	});

	it('devuelve null si no hay QR', async () => {
		await expect(buscarQr(captura(null, 800, 800))).resolves.toBeNull();
	});

	it('sube un JPG que vuelve a leer igual', async () => {
		const original = captura(CONTENIDO, 800, 1200, 200, 300);
		const jpg = new Blob(['final'], { type: 'image/jpeg' });
		original.jpg = async () => jpg;
		const abrir = vi.fn().mockResolvedValueOnce(original).mockResolvedValue(captura(CONTENIDO, 800, 1200, 200, 300));
		await expect(prepararQr(new Blob(['x']), abrir)).resolves.toEqual({ ok: true, contenido: CONTENIDO, jpg });
		expect(abrir).toHaveBeenLastCalledWith(jpg);
	});

	it('no sube un JPG en el que el QR dejó de leerse o se lee distinto', async () => {
		for (const final of [captura(null, 400, 400), captura('otra cosa', 400, 400, 40, 40)]) {
			const abrir = vi.fn().mockResolvedValueOnce(captura(CONTENIDO, 400, 400, 40, 40)).mockResolvedValue(final);
			await expect(prepararQr(new Blob(['x']), abrir)).resolves.toEqual({ ok: false, motivo: 'no_legible' });
		}
	});

	it('nunca devuelve más de 2 MB', async () => {
		const original = captura(CONTENIDO, 400, 400, 40, 40);
		original.jpg = async () => ({ type: 'image/jpeg', size: 2 * 1024 * 1024 + 1 }) as Blob;
		await expect(prepararQr(new Blob(['x']), vi.fn().mockResolvedValue(original))).resolves.toEqual({ ok: false, motivo: 'no_legible' });
	});

	it('distingue un archivo que no es imagen de una imagen sin QR', async () => {
		await expect(prepararQr(new Blob(['x']), vi.fn().mockResolvedValue(null))).resolves.toEqual({ ok: false, motivo: 'no_es_imagen' });
		await expect(prepararQr(new Blob(['x']), vi.fn().mockResolvedValue(captura(null, 300, 300)))).resolves.toEqual({ ok: false, motivo: 'sin_qr' });
	});
});
