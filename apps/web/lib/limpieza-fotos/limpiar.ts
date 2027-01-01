import 'server-only';

import { createAdminSupabaseClient, type SupabaseAdminClient } from '@/lib/supabase/admin';

export type Parte = 'qr' | 'verificaciones' | 'evidencia' | 'apelaciones';

export type ResultadoLimpieza = {
  qr: { borradas: number; confirmadas: number };
  verificaciones: { borradas: number; confirmadas: number };
  evidencia: { borradas: number };
  apelaciones: { borradas: number };
  fallas: Parte[];
};

type Respuesta = { data: unknown; error: unknown };
// Estas funciones no están en los tipos generados.
type Rpc = (
  fn: (typeof BUCKETS)[keyof typeof BUCKETS][number],
  args: { p_limite: number } | { p_paths: string[] },
) => PromiseLike<Respuesta>;

// Por bucket: la función que lista y, si la base lo registra, la que confirma.
const BUCKETS = {
  'revision-qr': ['fotos_qr_para_borrar', 'confirmar_fotos_qr_borradas'],
  verificaciones: ['verificaciones_para_borrar', 'confirmar_verificaciones_borradas'],
  'evidencia-ordenes': ['evidencia_huerfana'],
  apelaciones: ['apelaciones_huerfanas'],
} as const;

const LOTE = 100;
// Por bucket: pasado este tiempo no se empieza otra tanda, así siempre se llega a todos.
// Entre los cuatro tienen que entrar en el maxDuration de la ruta (60 s).
const PLAZO_MS = 12_000;

// Los errores de la base y de Storage pueden traer rutas: solo se registra el paso.
function fallo(paso: string): false {
  console.error(`limpieza de fotos: falló ${paso}`);
  return false;
}

async function limpiarBucket(
  admin: SupabaseAdminClient,
  bucket: keyof typeof BUCKETS,
  total: { borradas: number; confirmadas?: number },
): Promise<boolean> {
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const [listar, confirmar]: readonly [Parameters<Rpc>[0], Parameters<Rpc>[0]?] = BUCKETS[bucket];
  const fin = Date.now() + PLAZO_MS;

  do {
    const lista = await rpc(listar, { p_limite: LOTE });
    if (lista.error || !Array.isArray(lista.data)) return fallo(`listar ${bucket}`);
    const rutas = lista.data.filter((ruta): ruta is string => typeof ruta === 'string');
    if (rutas.length === 0) return true;

    // Por la API y no por SQL: así se borra también el archivo.
    const borrado = await admin.storage.from(bucket).remove(rutas);
    if (borrado.error) return fallo(`borrar ${bucket}`);
    total.borradas += borrado.data.length;
    let avance = borrado.data.length;

    if (confirmar) {
      // Se confirma todo lo listado, no solo lo recién borrado: completa una corrida cortada.
      const confirmacion = await rpc(confirmar, { p_paths: rutas });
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
  const resultado: ResultadoLimpieza = {
    qr: { borradas: 0, confirmadas: 0 },
    verificaciones: { borradas: 0, confirmadas: 0 },
    evidencia: { borradas: 0 },
    apelaciones: { borradas: 0 },
    fallas: [],
  };
  const admin = createAdminSupabaseClient();
  const partes = [
    ['qr', 'revision-qr'],
    ['verificaciones', 'verificaciones'],
    ['evidencia', 'evidencia-ordenes'],
    ['apelaciones', 'apelaciones'],
  ] as const;

  for (const [parte, bucket] of partes) {
    const ok = admin
      ? await limpiarBucket(admin, bucket, resultado[parte]).catch(() => fallo(bucket))
      : fallo(`conectar para ${bucket}`);
    if (!ok) resultado.fallas.push(parte);
  }
  return resultado;
}
