import { cache } from 'react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { SeccionId } from './secciones';

type Cola = { total: number; desde: string | null };
export type Pendientes = {
  casos?: { total: number; reclamos: number; devoluciones: number; otros: number };
  qr?: Cola;
  identidades?: Cola;
  cuentas_en_revision?: number;
  apelaciones?: Cola;
  denuncias?: Cola;
  cierres_fallidos?: number;
  tiendas?: Cola;
};

/** Una sola lectura por pedido para el menú y el Inicio. Null: no se pudo leer, que no es «nada pendiente». */
export const leerPendientes = cache(async (): Promise<Pendientes | null> => {
  try {
    const db = await createServerSupabaseClient();
    if (!db) return null;
    const rpc = db.rpc.bind(db) as unknown as (f: 'pendientes_admin') => PromiseLike<{ data: unknown; error: unknown }>;
    const { data, error } = await rpc('pendientes_admin');
    if (!error && (data as { ok?: boolean } | null)?.ok) return data as Pendientes;
  } catch {
    // Se informa igual que una respuesta con error.
  }
  console.error('admin: no se pudieron leer los pendientes');
  return null;
});

export function numerosDe(p: Pendientes | null): Partial<Record<SeccionId, number>> {
  if (!p) return {};
  const numeros: Partial<Record<SeccionId, number | undefined>> = {
    pagos: p.casos || p.qr ? (p.casos?.total ?? 0) + (p.qr?.total ?? 0) : undefined,
    identidades: p.identidades?.total,
    denuncias: p.denuncias?.total,
    // Las tiendas por revisar se atienden desde Cuentas.
    cuentas: p.cuentas_en_revision === undefined && !p.tiendas ? undefined : (p.cuentas_en_revision ?? 0) + (p.tiendas?.total ?? 0),
    apelaciones: p.apelaciones?.total,
    cierres: p.cierres_fallidos,
  };
  return Object.fromEntries(Object.entries(numeros).filter(([, n]) => n));
}
