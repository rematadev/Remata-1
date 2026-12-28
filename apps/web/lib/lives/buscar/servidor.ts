import 'server-only';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buscarLives, type ClienteBusqueda } from './consultar';
import type { ResultadoLive } from './types';

/** Nunca rompe la página que lo usa. El registro no lleva lo buscado. */
export async function livesAlAire(texto: string): Promise<ResultadoLive[]> {
  try {
    const cliente = await createServerSupabaseClient();
    if (cliente) return await conLimite(buscarLives(cliente as unknown as ClienteBusqueda, texto), 4000);
    if (process.env.NODE_ENV === 'production') return [];
    const { crearFuenteMock } = await import('@/lib/lives/feed/fuente-mock');
    return await crearFuenteMock().buscar(texto);
  } catch {
    console.error('subastas: no se pudieron buscar los lives al aire');
    return [];
  }
}
