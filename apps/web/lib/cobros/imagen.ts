// El canvas saca la imagen sin EXIF (GPS incluido) y ya orientada. Nada se guarda en el navegador.
import { escalar, type Abrir, type Imagen } from './leer-qr';

export const MAX_BYTES_FOTO_REVISION = 5 * 1024 * 1024;
// Por debajo de 1600 px las letras del carnet y del papel dejan de leerse.
const LADOS_FOTO = [2400, 2000, 1600];
const CALIDADES_FOTO = [0.9, 0.8, 0.7];

export const abrirImagen: Abrir = async (archivo) => {
	const url = URL.createObjectURL(archivo);
	const elemento = new Image();
	try {
		await new Promise<void>((listo, fallar) => {
			elemento.onload = () => listo();
			elemento.onerror = () => fallar(new Error('No se pudo decodificar.'));
			elemento.src = url;
		});
	} catch {
		return null;
	} finally {
		URL.revokeObjectURL(url);
	}
	const { naturalWidth: ancho, naturalHeight: alto } = elemento;
	if (!ancho || !alto) return null;
	const dibujar = (sx: number, sy: number, sw: number, sh: number, w: number, h: number) => {
		const lienzo = document.createElement('canvas');
		lienzo.width = w;
		lienzo.height = h;
		const contexto = lienzo.getContext('2d', { willReadFrequently: true });
		if (!contexto) return null;
		// JPEG no tiene transparencia: sin fondo, un PNG transparente saldría negro.
		contexto.fillStyle = '#FFFFFF';
		contexto.fillRect(0, 0, w, h);
		contexto.drawImage(elemento, sx, sy, sw, sh, 0, 0, w, h);
		return { lienzo, contexto };
	};
	const imagen: Imagen = {
		ancho,
		alto,
		pixeles: (r, d) => dibujar(r.x, r.y, r.ancho, r.alto, d.ancho, d.alto)?.contexto.getImageData(0, 0, d.ancho, d.alto).data ?? null,
		jpg: (d, calidad) => {
			const dibujo = dibujar(0, 0, ancho, alto, d.ancho, d.alto);
			return dibujo ? new Promise((listo) => dibujo.lienzo.toBlob(listo, 'image/jpeg', calidad)) : Promise.resolve(null);
		},
	};
	return imagen;
};

/** Foto del carnet lista para subir; null si no se puede leer o no entra en 5 MB. */
export async function prepararFoto(archivo: Blob, abrir: Abrir = abrirImagen): Promise<Blob | null> {
	const original = await abrir(archivo);
	if (!original) return null;
	for (const lado of LADOS_FOTO) {
		for (const calidad of CALIDADES_FOTO) {
			const jpg = await original.jpg(escalar(original, lado), calidad);
			if (!jpg || jpg.type !== 'image/jpeg') return null;
			if (jpg.size <= MAX_BYTES_FOTO_REVISION) return jpg;
		}
	}
	return null;
}
