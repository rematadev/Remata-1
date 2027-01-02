import 'server-only';

import { createAdminSupabaseClient, type SupabaseAdminClient } from '@/lib/supabase/admin';

export type ResultadoRetiradas = { copiadas: number; sinArchivo: number; vencidas: number; falla: boolean };

type Retirada = { id: string; bucket: string; ruta: string; ruta_copia: string; borrar_publica: boolean };
type Vencida = { id: string; ruta_copia: string };
// Estas funciones no están en los tipos generados.
type Rpc = (fn: string, args: { p_limite: number } | { p_id: string }) => PromiseLike<{ data: unknown; error: unknown }>;

const COPIAS = 'fotos-retiradas';
const LOTE = 10;
const PLAZO_MS = 12_000;

// Solo el paso: los errores pueden traer rutas.
function fallo(paso: string): false {
  console.error(`fotos retiradas: falló ${paso}`);
  return false;
}

// Listando: así «no está» no se confunde con «no se pudo saber».
async function existe(admin: SupabaseAdminClient, bucket: string, ruta: string): Promise<boolean | null> {
  const corte = ruta.lastIndexOf('/');
  const nombre = ruta.slice(corte + 1);
  const { data, error } = await admin.storage.from(bucket).list(ruta.slice(0, Math.max(corte, 0)), { search: nombre });
  return error || !data ? null : data.some((o) => o.name === nombre);
}

async function confirmar(rpc: Rpc, fn: string, id: string) {
  const { data, error } = await rpc(fn, { p_id: id });
  return !error && (data as { ok?: boolean } | null)?.ok === true;
}

/** Copia privada, borra la pública si nadie más la usa y confirma. */
async function retirar(admin: SupabaseAdminClient, rpc: Rpc, foto: Retirada, total: ResultadoRetiradas) {
  const original = await admin.storage.from(foto.bucket).download(foto.ruta);
  if (original.data) {
    const copia = await admin.storage.from(COPIAS)
      .upload(foto.ruta_copia, original.data, { upsert: true, contentType: original.data.type || 'image/jpeg' });
    if (copia.error) return fallo('copiar');
    if (foto.borrar_publica && (await admin.storage.from(foto.bucket).remove([foto.ruta])).error) return fallo('borrar la pública');
    if (!(await confirmar(rpc, 'confirmar_foto_retirada', foto.id))) return fallo('confirmar la copia');
    total.copiadas += 1;
    return true;
  }
  // Solo se da por hecha si seguro ya no está; si sigue o no se sabe, se reintenta.
  if ((await existe(admin, foto.bucket, foto.ruta)) !== false) return fallo('leer la pública');
  const copiada = await existe(admin, COPIAS, foto.ruta_copia);
  if (copiada === null) return fallo('buscar la copia');
  if (!(await confirmar(rpc, 'confirmar_foto_retirada', foto.id))) return fallo('confirmar la copia');
  if (copiada) total.copiadas += 1;
  else {
    total.sinArchivo += 1;
    console.error('fotos retiradas: no estaba ni la pública ni la copia; se da por hecha');
  }
  return true;
}

async function borrarVencida(admin: SupabaseAdminClient, rpc: Rpc, foto: Vencida, total: ResultadoRetiradas) {
  if ((await admin.storage.from(COPIAS).remove([foto.ruta_copia])).error) return fallo('borrar una copia vencida');
  if (!(await confirmar(rpc, 'confirmar_foto_retirada_borrada', foto.id))) return fallo('confirmar una copia vencida');
  total.vencidas += 1;
  return true;
}

// Sigue mientras el lote venga completo y salga entero: lo que falla queda para la próxima corrida.
async function porLotes<T>(rpc: Rpc, fn: string, fin: number, una: (fila: T) => Promise<boolean>): Promise<boolean> {
  let todo = true;
  do {
    const { data, error } = await rpc(fn, { p_limite: LOTE });
    if (error || !Array.isArray(data)) return fallo('listar');
    for (const fila of data as T[]) {
      if (!(await una(fila).catch(() => fallo('una foto')))) todo = false;
    }
    if (data.length < LOTE) break;
  } while (todo && Date.now() < fin);
  return todo;
}

export async function procesarFotosRetiradas(): Promise<ResultadoRetiradas> {
  const total: ResultadoRetiradas = { copiadas: 0, sinArchivo: 0, vencidas: 0, falla: false };
  const admin = createAdminSupabaseClient();
  if (!admin) {
    total.falla = !fallo('conectar');
    return total;
  }
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const fin = Date.now() + PLAZO_MS;
  const copias = await porLotes<Retirada>(rpc, 'tomar_fotos_retiradas', fin, (f) => retirar(admin, rpc, f, total))
    .catch(() => fallo('copiar'));
  const vencidas = await porLotes<Vencida>(rpc, 'fotos_retiradas_vencidas', fin, (f) => borrarVencida(admin, rpc, f, total))
    .catch(() => fallo('vencidas'));
  total.falla = !copias || !vencidas;
  return total;
}
