'use server';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/lib/supabase/types';
import { registrarError } from '../log';
import type { CrearProductoLiveResult } from './action-state';
import { cargaRapidaSchema } from './schema';

const FALLO = { ok: false, codigo: 'ERROR', error: 'No pudimos guardar el producto. Intentá de nuevo.' } as const;

type CrearRpc = (
  fn: 'crear_producto_live',
  args: Database['public']['Functions']['crear_producto_live']['Args'],
) => PromiseLike<{ data: Json | null; error: { code?: string; message: string } | null }>;

/**
 * La RPC agrega al live del vendedor y verifica si quien llama es el dueño o tiene permiso Productos.
 * La foto tiene que estar subida a la carpeta de quien llama, no a la del vendedor.
 * Reintentar con el mismo solicitudId no duplica el producto.
 */
export async function crearProductoLive(input: unknown): Promise<CrearProductoLiveResult> {
  const parsed = cargaRapidaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, codigo: parsed.error.issues[0].path[0] === 'descripcion' ? 'DESCRIPCION_INVALIDA' : 'DATOS_INVALIDOS', error: parsed.error.issues[0].message };
  }
  const datos = parsed.data;

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return FALLO;
    const { data: sesion, error: errorSesion } = await supabase.auth.getUser();
    if (errorSesion || !sesion.user) return { ok: false, codigo: 'SIN_SESION', error: 'Necesitás iniciar sesión.' };

    if (!datos.fotoRuta.startsWith(`${sesion.user.id}/`)) return { ok: false, codigo: 'FOTO_INVALIDA', error: 'Volvé a subir la foto.' };

    const rpc = supabase.rpc.bind(supabase) as CrearRpc;
    const { data, error } = await rpc('crear_producto_live', {
      p_live_id: datos.liveId,
      p_producto_id: datos.solicitudId,
      p_titulo: datos.titulo,
      p_precio: datos.precio,
      p_condicion: datos.condicion,
      p_foto_path: datos.fotoRuta,
      ...(datos.descripcion ? { p_descripcion: datos.descripcion } : {}),
    });
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      registrarError('crear_producto_live', error);
      return FALLO;
    }
    if (data.ok === true && typeof data.producto_id === 'string' && typeof data.live_producto_id === 'string') {
      return { ok: true, productoId: data.producto_id, liveProductoId: data.live_producto_id };
    }
    if (typeof data.codigo !== 'string' || typeof data.error !== 'string') return FALLO;
    return { ok: false, codigo: data.codigo, error: data.error };
  } catch (e) {
    registrarError('carga rápida', e);
    return FALLO;
  }
}
