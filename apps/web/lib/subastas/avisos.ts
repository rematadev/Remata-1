import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import { MOCK_AVISOS } from '@/lib/mocks/data';
import type { AvisoPostor } from './types';

type AvisoRow = Database['public']['Tables']['avisos_postores']['Row'];

export async function getAvisosSinLeer(usuarioId: string): Promise<AvisoPostor[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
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
    return [];
  }

  return ((data ?? []) as AvisoRow[]).map((a) => ({ id: a.id, subastaId: a.subasta_id, mensaje: a.mensaje }));
}
