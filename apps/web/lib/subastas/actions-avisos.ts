'use server';

import { revalidatePath } from 'next/cache';
import { redirect, RedirectType } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function marcarAvisoLeido(formData: FormData): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const rpcCall = supabase?.rpc.bind(supabase) as unknown as
    | ((fn: string, args: Record<string, unknown>) => PromiseLike<{ data: { ok?: boolean } | null; error: object | null }>)
    | undefined;

  const respuesta = await rpcCall?.('marcar_aviso_leido', { p_aviso_id: String(formData.get('avisoId') ?? '') });

  const pestana = formData.get('tab');
  const volver = pestana === 'ganadas' || pestana === 'pujando' ? pestana : null;

  if (!respuesta || respuesta.error || !respuesta.data?.ok) {
    redirect(`/mis-ordenes?${volver ? `tab=${volver}&` : ''}aviso=error`);
  }

  revalidatePath('/mis-ordenes');
  // Navegar también al acertar: así no queda el error de un intento anterior.
  redirect(`/mis-ordenes?tab=${volver ?? 'pujando'}`, RedirectType.replace);
}
