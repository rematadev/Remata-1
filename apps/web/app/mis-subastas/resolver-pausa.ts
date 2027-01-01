'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { leerAvisos } from '@/lib/avisos-remata/leer';
import { decisionesSobreSubastas, retirada } from '@/lib/avisos-remata/subastas';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type Resolver = (nombre: 'resolver_pausa', args: {
  p_subasta_id: string; p_accion: 'reiniciar' | 'archivar'; p_horas: number | null;
}) => PromiseLike<{ data: string | null; error: object | null }>;

// La decisión llega atada al botón: el name/value del que envía no llega a la acción.
export async function resolverPausa(accion: 'reiniciar' | 'archivar', form: FormData) {
  const id = form.get('id');
  const horas = accion === 'reiniciar' ? Number(form.get('horas')) : null;
  const fallo = '/mis-subastas?pausa=error';
  if (typeof id !== 'string' || (accion !== 'archivar' && accion !== 'reiniciar') ||
      (horas !== null && ![1,3,6,12,24,72,168].includes(horas))) redirect(fallo);
  const db = await createServerSupabaseClient();
  if (!db) redirect(fallo);
  const resolver = db.rpc.bind(db) as Resolver;
  const { data, error } = await resolver('resolver_pausa', {
    p_subasta_id: id, p_accion: accion, p_horas: horas,
  });
  if (error || !data) {
    const decision = decisionesSobreSubastas((await leerAvisos(db)) ?? []).get(id);
    redirect(retirada(decision) ? '/mis-subastas?pausa=retirada' : fallo);
  }
  revalidatePath('/mis-subastas');
  if (accion === 'archivar') redirect('/mis-subastas?pausa=archivada');
  revalidatePath('/subastas');
  redirect(`/subastas/${data}`);
}
