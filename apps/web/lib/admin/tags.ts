'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { consultasAdmin } from './consultas';
import { explicarRechazo } from './rechazos';

const SIN_RESPUESTA = 'No pudimos quitar el tag. Intentá de nuevo.';
const datos = z.object({ liveId: z.string().uuid(), clave: z.string().min(1).max(200) });

export async function quitarTagLive(liveId: string, clave: string): Promise<{ ok: true } | { ok: false; error: string; nota?: string }> {
  if (!datos.safeParse({ liveId, clave }).success) return { ok: false, error: SIN_RESPUESTA };
  try {
    const admin = await consultasAdmin();
    if (!admin) return { ok: false, error: 'No estás autorizado.' };
    const { data, error } = await admin.quitarTag(liveId, clave);
    if (error || !data) {
      console.error('admin: quitar_tag_live falló');
      return { ok: false, error: SIN_RESPUESTA };
    }
    // También si la base lo rechazó: la lista puede haber quedado vieja.
    revalidatePath('/admin/tags');
    if (data.ok) return { ok: true };
    const nota = explicarRechazo(data.codigo);
    return { ok: false, error: data.error ?? SIN_RESPUESTA, ...(nota && { nota }) };
  } catch {
    console.error('admin: quitar_tag_live falló');
    return { ok: false, error: SIN_RESPUESTA };
  }
}
