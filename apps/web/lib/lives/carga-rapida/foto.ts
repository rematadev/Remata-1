// Sin dependencias de servidor: la pantalla lo usa para subir la foto antes de crear el producto.

export const BUCKET_FOTOS = 'fotos-productos';
/** El bucket impone el mismo límite y los mismos tipos. */
export const MAX_BYTES_FOTO = 5 * 1024 * 1024;

const EXTENSIONES = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);

// crypto.randomUUID no existe en HTTP sin TLS (probar desde el celular por la red local).
export function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Ruta nueva dentro de la carpeta del usuario; null si el archivo no sirve. */
export function rutaDeFoto(usuarioId: string, archivo: { type: string; size: number }): string | null {
  const extension = EXTENSIONES.get(archivo.type);
  if (!extension || archivo.size <= 0 || archivo.size > MAX_BYTES_FOTO) return null;
  return `${usuarioId}/${uuid()}.${extension}`;
}
