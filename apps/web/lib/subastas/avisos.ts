import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import { MOCK_AVISOS } from '@/lib/mocks/data';
import { mockPermitido } from './mock-permitido';
import type { AvisoPostor } from './types';

/** Lo que lee quien pujó, sin el motivo. Con pujas, una subasta oculta no vuelve igual. */
export const textoRetirada = (mensaje: string) =>
  mensaje.startsWith('Remata canceló') ? 'Remata canceló esta subasta' : 'Remata ocultó esta subasta. Tu puja ya no cuenta.';

export const esRetirada = (mensaje: string) => /^Remata (ocultó|canceló)/.test(mensaje);

type AvisoRow = Database['public']['Tables']['avisos_postores']['Row'];

/** null: no se pudieron leer (no es lo mismo que no tener avisos). */
export async function getAvisosSinLeer(usuarioId: string): Promise<AvisoPostor[] | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    if (!mockPermitido()) return null;
    return MOCK_AVISOS.filter((a) => a.usuarioId === usuarioId)
      .map(({ id, subastaId, mensaje }) => ({ id, subastaId, mensaje }));
  }

  const { data, error } = await supabase
    .from('avisos_postores')
    .select('*')
    .eq('usuario_id', usuarioId)
    .is('leido_en', null)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('No se pudieron leer los avisos', { usuarioId, error });
    return null;
  }

  return ((data ?? []) as AvisoRow[]).map((a) => ({ id: a.id, subastaId: a.subasta_id, mensaje: a.mensaje }));
}

/** Subastas que Remata ocultó o canceló y en las que pujó, leídas o no: la subasta ya no se puede consultar. */
export async function getRetiradasPorRemata(usuarioId: string): Promise<{ subastaId: string; titulo: string; texto: string }[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('avisos_postores')
    .select('*')
    .eq('usuario_id', usuarioId)
    .like('mensaje', 'Remata %')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('No se pudieron leer las subastas retiradas por Remata', { usuarioId, error });
    return [];
  }

  // Una corrección también empieza con «Remata », pero la subasta sigue.
  return ((data ?? []) as AvisoRow[]).filter((a) => esRetirada(a.mensaje)).map((a) => ({ subastaId: a.subasta_id, titulo: /"(.*)"/.exec(a.mensaje)?.[1] ?? 'Subasta', texto: textoRetirada(a.mensaje) }));
}
