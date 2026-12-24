import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type AccesoEstudio =
  /** userId null: datos de muestra en desarrollo, sin Supabase. */
  | { tipo: 'listo'; userId: string | null }
  | { tipo: 'sin_sesion' | 'sin_celular' | 'sin_perfil' | 'restringida' | 'error' };

const SIN_SESION = ['AuthSessionMissingError', 'AuthInvalidJwtError'];

function fallo(paso: string, codigo?: string): AccesoEstudio {
  console.error(`estudio: no se pudo revisar el acceso (${paso})`, codigo);
  return { tipo: 'error' };
}

/** /lives/ es público en el middleware: el estudio revisa la sesión acá. */
export async function accesoEstudio(): Promise<AccesoEstudio> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return process.env.NODE_ENV === 'production' ? { tipo: 'error' } : { tipo: 'listo', userId: null };
  }
  const { data, error } = await supabase.auth.getUser();
  if (error && !SIN_SESION.includes(error.name)) return fallo('sesión', error.name);
  const user = data?.user;
  if (error || !user) return { tipo: 'sin_sesion' };

  const habilitada = await supabase.rpc('mi_cuenta_remata_habilitada');
  if (habilitada.error) return fallo('estado de la cuenta', habilitada.error.code);
  if (habilitada.data === false) return { tipo: 'restringida' };

  const perfil = await supabase.from('usuarios').select('id').eq('id', user.id).maybeSingle();
  if (perfil.error) return fallo('perfil', perfil.error.code);
  // El celular primero: completar el perfil no lo verifica.
  if (!user.phone_confirmed_at) return { tipo: 'sin_celular' };
  if (!perfil.data) return { tipo: 'sin_perfil' };
  return { tipo: 'listo', userId: user.id };
}
