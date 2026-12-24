// Sin dependencias de servidor: la pantalla lo usa para subir la foto antes de crear el producto.

export const BUCKET_FOTOS = 'fotos-productos';
/** El bucket impone el mismo límite y los mismos tipos. */
export const MAX_BYTES_FOTO = 5 * 1024 * 1024;

const EXTENSIONES = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);

/** Ruta nueva dentro de la carpeta del usuario; null si el archivo no sirve. */
export function rutaDeFoto(usuarioId: string, archivo: { type: string; size: number }): string | null {
  const extension = EXTENSIONES.get(archivo.type);
  if (!extension || archivo.size <= 0 || archivo.size > MAX_BYTES_FOTO) return null;
  return `${usuarioId}/${crypto.randomUUID()}.${extension}`;
}
