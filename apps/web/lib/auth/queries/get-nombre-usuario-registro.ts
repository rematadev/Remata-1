import { consultarNombreUsuarioDisponible } from '@/lib/auth/consultar-nombre-usuario';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type NombreUsuarioRegistro = {
  /** Username chosen at /auth/registro (signup user_metadata), if any. */
  nombreUsuario: string | null;
  /** false when someone else took it between signup and completar-perfil. */
  disponible: boolean;
};

export async function getNombreUsuarioRegistro(): Promise<NombreUsuarioRegistro> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return { nombreUsuario: null, disponible: true };
  }

  const {
    data: { user }
  } = await supabase.auth.getUser();
  const metadata: unknown = user?.user_metadata?.nombre_usuario;

  if (typeof metadata !== 'string' || !metadata) {
    return { nombreUsuario: null, disponible: true };
  }

  const disponible = await consultarNombreUsuarioDisponible(supabase, metadata);

  // If the check fails, assume it is free; the action reports a real conflict.
  return { nombreUsuario: metadata, disponible: disponible ?? true };
}
