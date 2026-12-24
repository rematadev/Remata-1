import 'server-only';

import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/types';
import { registrarError } from '../log';
import type { LimpiarFotosResult } from './action-state';
import { BUCKET_FOTOS } from './foto';

type HuerfanasRpc = (
  fn: 'fotos_producto_huerfanas',
  args: Database['public']['Functions']['fotos_producto_huerfanas']['Args'],
) => PromiseLike<{ data: string[] | null; error: { code?: string; message: string } | null }>;

/** Borra hasta 100 fotos de más de 24 h que ningún producto usa. Repetible. */
export async function limpiarFotosHuerfanas(): Promise<LimpiarFotosResult> {
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) return { ok: false };
    const rpc = admin.rpc.bind(admin) as unknown as HuerfanasRpc;
    const { data, error } = await rpc('fotos_producto_huerfanas', { p_limite: 100 });
    if (error || !data) {
      registrarError('fotos_producto_huerfanas', error);
      return { ok: false };
    }
    if (data.length === 0) return { ok: true, borradas: 0 };
    // Por la API y no por SQL: así se borra también el archivo.
    const borrado = await admin.storage.from(BUCKET_FOTOS).remove(data);
    if (borrado.error) {
      registrarError('borrar fotos huérfanas', borrado.error);
      return { ok: false };
    }
    return { ok: true, borradas: borrado.data.length };
  } catch (e) {
    registrarError('limpiar fotos', e);
    return { ok: false };
  }
}
