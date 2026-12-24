'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function marcarAvisoLeido(formData: FormData): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const rpcCall = supabase?.rpc.bind(supabase) as unknown as
    | ((fn: string, args: Record<string, unknown>) => PromiseLike<{ data: { ok?: boolean } | null; error: object | null }>)
    | undefined;

  const respuesta = await rpcCall?.('marcar_aviso_leido', { p_aviso_id: String(formData.get('avisoId') ?? '') });

  if (!respuesta || respuesta.error || !respuesta.data?.ok) redirect('/mis-ordenes?aviso=error');

  revalidatePath('/mis-ordenes');
}
