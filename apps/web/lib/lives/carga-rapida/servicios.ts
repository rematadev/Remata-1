import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { CrearProductoLiveResult } from './action-state';
import { crearProductoLive } from './actions';
import { BUCKET_FOTOS } from './foto';
import type { CargaRapidaInput } from './schema';

export type ServiciosCarga = {
  subir(ruta: string, foto: Blob): Promise<{ ok: true } | { ok: false; error: string }>;
  crear(entrada: CargaRapidaInput): Promise<CrearProductoLiveResult>;
};

type ErrorStorage = { message: string; error?: string; status?: number; statusCode?: string };

const TOPE = 'Llegaste al límite de 60 fotos en 24 horas.';
// La ruta es un UUID propio de este formulario: si ya existe, la subió un intento anterior.
const yaExiste = (e: ErrorStorage) => e.status === 409 || e.statusCode === '409' || e.error === 'Duplicate';

/** null: producción sin Supabase. Nunca datos de muestra ahí. */
export function crearServicios(): ServiciosCarga | null {
  const cliente = createBrowserSupabaseClient();
  if (!cliente) {
    if (process.env.NODE_ENV === 'production') return null;
    return {
      async subir() {
        return { ok: true };
      },
      async crear({ solicitudId }) {
        return { ok: true, productoId: solicitudId, liveProductoId: `muestra-${solicitudId}` };
      },
    };
  }
  return {
    async subir(ruta, foto) {
      const { error } = await cliente.storage.from(BUCKET_FOTOS).upload(ruta, foto, { upsert: false, contentType: foto.type });
      const fallo = error as ErrorStorage | null;
      if (!fallo || yaExiste(fallo)) return { ok: true };
      if (fallo.message.includes(TOPE)) return { ok: false, error: TOPE };
      console.error('carga rápida: no se pudo subir la foto', fallo.statusCode ?? fallo.status ?? 'sin código');
      return { ok: false, error: 'No pudimos subir la foto. Intentá de nuevo.' };
    },
    crear: crearProductoLive,
  };
}
