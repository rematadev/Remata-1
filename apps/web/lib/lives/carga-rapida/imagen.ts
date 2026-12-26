// Solo navegador. La foto se vuelve a codificar en un canvas: sale sin EXIF (GPS incluido) y ya orientada.
import { MAX_BYTES_FOTO } from './foto';

export type FotoPreparada = { ok: true; foto: Blob } | { ok: false; error: string };

const LADOS = [1600, 1200, 900];
const LADO_PERFIL = 512;
const CALIDADES = [0.85, 0.7, 0.55];
const NO_SE_LEE = 'Tu navegador no puede leer esta foto. Probá con otra en JPG o PNG, o sacale una captura de pantalla.';
const SIN_IMAGEN = 'La cámara todavía no muestra imagen. Esperá un segundo y volvé a capturar.';

export function medidasDestino(ancho: number, alto: number, lado = LADOS[0]) {
  const escala = Math.min(1, lado / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/** Recorte cuadrado del centro: para la foto de perfil. */
export function recorteCentral(ancho: number, alto: number) {
  const lado = Math.min(ancho, alto);
  return { x: Math.round((ancho - lado) / 2), y: Math.round((alto - lado) / 2), lado };
}

async function codificarPerfil(imagen: HTMLImageElement): Promise<Blob | null> {
  const { x, y, lado } = recorteCentral(imagen.naturalWidth, imagen.naturalHeight);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = Math.min(LADO_PERFIL, lado);
  const contexto = lienzo.getContext('2d');
  if (!contexto) return null;
  contexto.fillStyle = '#FFFFFF';
  contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  contexto.drawImage(imagen, x, y, lado, lado, 0, 0, lienzo.width, lienzo.height);
  const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', CALIDADES[0]));
  return blob?.type === 'image/jpeg' ? blob : null;
}

async function codificar(fuente: CanvasImageSource, ancho: number, alto: number): Promise<Blob | null> {
  const lienzo = document.createElement('canvas');
  for (const lado of LADOS) {
    const destino = medidasDestino(ancho, alto, lado);
    lienzo.width = destino.ancho;
    lienzo.height = destino.alto;
    const contexto = lienzo.getContext('2d');
    if (!contexto) return null;
    // JPEG no tiene transparencia: sin fondo, un PNG transparente saldría negro.
    contexto.fillStyle = '#FFFFFF';
    contexto.fillRect(0, 0, destino.ancho, destino.alto);
    contexto.drawImage(fuente, 0, 0, destino.ancho, destino.alto);
    for (const calidad of CALIDADES) {
      const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', calidad));
      if (!blob || blob.type !== 'image/jpeg') return null;
      if (blob.size <= MAX_BYTES_FOTO) return blob;
    }
  }
  return null;
}

/** Un <img> aplica la orientación EXIF al dibujarlo y lee HEIC donde el navegador sabe hacerlo. */
export const prepararArchivo = (archivo: Blob) => preparar(archivo, (i) => codificar(i, i.naturalWidth, i.naturalHeight));
export const prepararPerfil = (archivo: Blob) => preparar(archivo, codificarPerfil);

async function preparar(archivo: Blob, convertir: (imagen: HTMLImageElement) => Promise<Blob | null>): Promise<FotoPreparada> {
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    await new Promise<void>((listo, fallar) => {
      imagen.onload = () => listo();
      imagen.onerror = () => fallar(new Error('No se pudo decodificar.'));
      imagen.src = url;
    });
    const foto =
      imagen.naturalWidth && imagen.naturalHeight ? await convertir(imagen) : null;
    return foto ? { ok: true, foto } : { ok: false, error: NO_SE_LEE };
  } catch (error) {
    console.error('foto: no se pudo leer', error instanceof Error ? error.name : 'desconocido');
    return { ok: false, error: NO_SE_LEE };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function capturarCuadro(video: HTMLVideoElement): Promise<FotoPreparada> {
  if (!video.videoWidth || !video.videoHeight) return { ok: false, error: SIN_IMAGEN };
  const foto = await codificar(video, video.videoWidth, video.videoHeight);
  return foto ? { ok: true, foto } : { ok: false, error: SIN_IMAGEN };
}
