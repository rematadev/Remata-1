import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import type { PujaItem } from './types';
import { getMockPujas } from '@/lib/mocks/data';

type PujaRow = Database['public']['Tables']['pujas']['Row'];
type PerfilPublico = Pick<Database['public']['Views']['perfiles_publicos']['Row'], 'id' | 'nombre_completo'>;

/**
 * Trae las últimas pujas de una subasta, ordenadas por más reciente.
 */
export async function getPujasBySubasta(subastaId: string, limit = 20): Promise<PujaItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return getMockPujas(subastaId).slice(0, limit);
  }

  const { data: pujasRaw, error: pujasError } = await supabase
    .from('pujas')
    .select('*')
    .eq('subasta_id', subastaId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (pujasError || !pujasRaw || pujasRaw.length === 0) {
    return [];
  }

  const pujas = pujasRaw as PujaRow[];

  // Traer nombres de compradores
  const compradorIds = [...new Set(pujas.map((p) => p.comprador_id))];
  const { data: compradoresRaw } = await supabase
    .from('perfiles_publicos')
    .select('id, nombre_completo')
    .in('id', compradorIds);

  const compradores = (compradoresRaw ?? []) as PerfilPublico[];
  const nombreMap = new Map(compradores.map((c) => [c.id, c.nombre_completo]));

  return pujas.map((row) => ({
    id: row.id,
    compradorId: row.comprador_id,
    compradorNombre: nombreMap.get(row.comprador_id) ?? 'Postor anónimo',
    monto: row.monto,
    creadaEn: row.created_at
  }));
}
