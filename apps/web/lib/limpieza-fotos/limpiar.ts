import 'server-only';

import { createAdminSupabaseClient, type SupabaseAdminClient } from '@/lib/supabase/admin';

export type Parte = 'qr' | 'evidencia';

export type ResultadoLimpieza = {
  qr: { borradas: number; confirmadas: number };
  evidencia: { borradas: number };
  fallas: Parte[];
};

type Respuesta = { data: unknown; error: unknown };
// Estas funciones no están en los tipos generados.
type Rpc = (
  fn: 'fotos_qr_para_borrar' | 'evidencia_huerfana' | 'confirmar_fotos_qr_borradas',
  args: { p_limite: number } | { p_paths: string[] },
) => PromiseLike<Respuesta>;

const LOTE = 100;
// Por bucket: pasado este tiempo no se empieza otra tanda, así siempre se llega a los dos.
const PLAZO_MS = 20_000;

// Los errores de la base y de Storage pueden traer rutas: solo se registra el paso.
function fallo(paso: string): false {
  console.error(`limpieza de fotos: falló ${paso}`);
  return false;
}

async function limpiarBucket(
  admin: SupabaseAdminClient,
  bucket: 'revision-qr' | 'evidencia-ordenes',
  total: { borradas: number; confirmadas?: number },
): Promise<boolean> {
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const esQr = bucket === 'revision-qr';
  const fin = Date.now() + PLAZO_MS;

  do {
    const lista = await rpc(esQr ? 'fotos_qr_para_borrar' : 'evidencia_huerfana', { p_limite: LOTE });
    if (lista.error || !Array.isArray(lista.data)) return fallo(`listar ${bucket}`);
    const rutas = lista.data.filter((ruta): ruta is string => typeof ruta === 'string');
    if (rutas.length === 0) return true;

    // Por la API y no por SQL: así se borra también el archivo.
    const borrado = await admin.storage.from(bucket).remove(rutas);
    if (borrado.error) return fallo(`borrar ${bucket}`);
    total.borradas += borrado.data.length;
    let avance = borrado.data.length;

    if (esQr) {
      // Se confirma todo lo listado, no solo lo recién borrado: completa una corrida cortada.
      const confirmacion = await rpc('confirmar_fotos_qr_borradas', { p_paths: rutas });
      const data = confirmacion.data as { ok?: boolean; borradas?: number } | null;
      if (confirmacion.error || !data?.ok) return fallo(`confirmar ${bucket}`);
      total.confirmadas = (total.confirmadas ?? 0) + (data.borradas ?? 0);
      avance ||= data.borradas ?? 0;
    }

    if (rutas.length < LOTE || avance === 0) return true;
  } while (Date.now() < fin);
  return true;
}

/** Borra las fotos privadas que ya no hacen falta, los carnets primero. Repetible. */
export async function limpiarFotosPrivadas(): Promise<ResultadoLimpieza> {
  const resultado: ResultadoLimpieza = { qr: { borradas: 0, confirmadas: 0 }, evidencia: { borradas: 0 }, fallas: [] };
  const admin = createAdminSupabaseClient();
  const partes = [
    ['qr', 'revision-qr'],
    ['evidencia', 'evidencia-ordenes'],
  ] as const;

  for (const [parte, bucket] of partes) {
    const ok = admin
      ? await limpiarBucket(admin, bucket, resultado[parte]).catch(() => fallo(bucket))
      : fallo(`conectar para ${bucket}`);
    if (!ok) resultado.fallas.push(parte);
  }
  return resultado;
}
