import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type AccesoEstudio =
  /** userId null: datos de muestra en desarrollo, sin Supabase. */
  | { tipo: 'listo'; userId: string | null }
  | { tipo: 'sin_sesion' | 'no_verificado' | 'restringida' | 'error' };

const SIN_SESION = ['AuthSessionMissingError', 'AuthInvalidJwtError'];

/** /lives/ es público en el middleware: el estudio revisa la sesión acá. */
export async function accesoEstudio(): Promise<AccesoEstudio> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return process.env.NODE_ENV === 'production' ? { tipo: 'error' } : { tipo: 'listo', userId: null };
  }
  const { data, error } = await supabase.auth.getUser();
  if (error && !SIN_SESION.includes(error.name)) return { tipo: 'error' };
  const user = data?.user;
  if (error || !user) return { tipo: 'sin_sesion' };

  const habilitada = await supabase.rpc('mi_cuenta_remata_habilitada');
  if (habilitada.error) return { tipo: 'error' };
  if (habilitada.data === false) return { tipo: 'restringida' };

  const perfil = await supabase.from('usuarios').select('id').eq('id', user.id).maybeSingle();
  if (perfil.error) return { tipo: 'error' };
  if (!user.phone_confirmed_at || !perfil.data) return { tipo: 'no_verificado' };
  return { tipo: 'listo', userId: user.id };
}
