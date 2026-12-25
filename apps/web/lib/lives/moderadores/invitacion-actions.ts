'use server';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { crearFuenteModeracion } from './fuente';
import { falloModeracion, TOKEN } from './modelo';

export async function verInvitacionLive(token: string) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return falloModeracion('INVITACION_NO_ENCONTRADA');
  const cliente = await createServerSupabaseClient();
  return cliente ? crearFuenteModeracion(cliente, null).ver(token) : falloModeracion();
}

export async function aceptarInvitacionLive(token: string) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return falloModeracion('INVITACION_NO_ENCONTRADA');
  const cliente = await createServerSupabaseClient();
  if (!cliente) return falloModeracion();
  // La RPC valida la sesión, el perfil, la invitación y la elegibilidad al aceptar.
  return crearFuenteModeracion(cliente, null).aceptar({ token });
}
