import jsQR from 'jsqr';
import { abrirImagen } from './imagen';

export type Medidas = { ancho: number; alto: number };
export type Recorte = Medidas & { x: number; y: number };
/** Una imagen ya decodificada: en el navegador la dibuja un canvas. */
export type Imagen = Medidas & {
	pixeles(recorte: Recorte, destino: Medidas): Uint8ClampedArray | null;
	jpg(destino: Medidas, calidad: number): Promise<Blob | null>;
};
export type Abrir = (archivo: Blob) => Promise<Imagen | null>;
export type QrPreparado =
	| { ok: true; contenido: string; jpg: Blob }
	| { ok: false; motivo: 'no_es_imagen' | 'sin_qr' | 'no_legible' };

export const MAX_BYTES_QR = 2 * 1024 * 1024;
const LADOS_JPG = [1600, 1200, 900];
const CALIDADES = [0.92, 0.82, 0.7];

export function escalar({ ancho, alto }: Medidas, lado: number): Medidas {
	const escala = Math.min(1, lado / Math.max(ancho, alto));
	return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/** Primero la imagen entera en tres tamaños; después recortes, porque suele ser una captura. */
function intentos({ ancho, alto }: Medidas) {
	const entera = { x: 0, y: 0, ancho, alto };
	const corto = Math.min(ancho, alto);
	const centrado = (lado: number) => ({ x: Math.round((ancho - lado) / 2), y: Math.round((alto - lado) / 2), ancho: lado, alto: lado });
	const recortes = [centrado(corto), centrado(Math.round(corto * 0.65))];
	const parte = { ancho: Math.round(ancho * 0.6), alto: Math.round(alto * 0.6) };
	for (const x of [0, ancho - parte.ancho]) for (const y of [0, alto - parte.alto]) recortes.push({ x, y, ...parte });
	// Bandas cuadradas a lo largo de una captura alta (o ancha).
	for (const p of [0, 0.25, 0.75, 1]) {
		recortes.push({ x: Math.round((ancho - corto) * p), y: Math.round((alto - corto) * p), ancho: corto, alto: corto });
	}
	return [
		...[1200, 800, 1600].map((lado) => ({ recorte: entera, destino: escalar(entera, lado) })),
		...recortes.map((recorte) => ({ recorte, destino: escalar(recorte, 1000) })),
	];
}

export async function buscarQr(imagen: Imagen): Promise<string | null> {
	for (const { recorte, destino } of intentos(imagen)) {
		// Deja pintar "Leyendo…" entre intento e intento.
		await new Promise((listo) => setTimeout(listo));
		const pixeles = imagen.pixeles(recorte, destino);
		const leido = pixeles && jsQR(pixeles, destino.ancho, destino.alto)?.data;
		if (leido) return leido;
	}
	return null;
}

/** Lee el QR y lo recodifica a JPG, comprobando que en el archivo final se siga leyendo igual. */
export async function prepararQr(archivo: Blob, abrir: Abrir = abrirImagen): Promise<QrPreparado> {
	const original = await abrir(archivo);
	if (!original) return { ok: false, motivo: 'no_es_imagen' };
	const contenido = await buscarQr(original);
	if (!contenido) return { ok: false, motivo: 'sin_qr' };
	for (const lado of LADOS_JPG) {
		for (const calidad of CALIDADES) {
			const jpg = await original.jpg(escalar(original, lado), calidad);
			if (!jpg || jpg.type !== 'image/jpeg') return { ok: false, motivo: 'no_legible' };
			if (jpg.size > MAX_BYTES_QR) continue;
			const releida = await abrir(jpg);
			if (releida && (await buscarQr(releida)) === contenido) return { ok: true, contenido, jpg };
			// Con menos calidad no se va a leer mejor: probar otro tamaño.
			break;
		}
	}
	return { ok: false, motivo: 'no_legible' };
}
