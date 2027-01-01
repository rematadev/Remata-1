import 'server-only';
import { cache } from 'react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Nivel } from './secciones';

type Consulta = (nombre: 'mis_niveles_remata') => PromiseLike<{ data: unknown; error: unknown }>;

/** Los niveles de quien mira. Vacío: no es del equipo. Lanza si no se pudo saber. */
export const leerNiveles = cache(async (): Promise<Nivel[]> => {
  const db = await createServerSupabaseClient();
  if (!db) return [];
  const { data, error } = await (db.rpc.bind(db) as unknown as Consulta)('mis_niveles_remata');
  if (error || !Array.isArray(data)) throw new Error('No pudimos comprobar el permiso de administración.');
  return data as Nivel[];
});
