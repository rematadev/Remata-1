export const BUCKET_PERFIL = 'fotos-perfil';

const RUTA = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/;

/** Dirección pública de una foto de perfil; null si no hay o la ruta no es una de las nuestras. */
export function urlFotoPerfil(ruta?: string | null): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return base && ruta && RUTA.test(ruta) ? `${base}/storage/v1/object/public/${BUCKET_PERFIL}/${ruta}` : null;
}
