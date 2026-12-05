import { createServerSupabaseClient } from '@/lib/supabase/server';
import { mapearCoordinacionEntrega, type CoordinacionEntrega, type CoordinacionEntregaRow } from './types';

/**
 * Coordinación de entrega de una orden. RLS solo deja leerla al comprador y al
 * vendedor. En mock mode (o sin orden persistida) no hay coordinación.
 */
export async function getCoordinacionEntrega(ordenId: string | null): Promise<CoordinacionEntrega | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase || !ordenId) return null;

  const { data, error } = await supabase
    .from('coordinacion_entrega')
    .select('*')
    .eq('orden_id', ordenId)
    .maybeSingle();

  if (error) {
    console.error('No se pudo leer coordinacion_entrega', { ordenId, error: error.message });
    return null;
  }

  return data ? mapearCoordinacionEntrega(data as CoordinacionEntregaRow) : null;
}
