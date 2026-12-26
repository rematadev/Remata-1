import type { CurrentUserLookup } from '@/lib/types/auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fromBoliviaE164 } from '@/lib/validations/auth/phone';
import { MOCK_CURRENT_USER } from '@/lib/mocks/data';

export async function getCurrentUser(): Promise<CurrentUserLookup> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return MOCK_CURRENT_USER;
  }

  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError) {
    return {
      status: 'unavailable',
      user: null,
      message: 'No pudimos revisar tu sesión en este momento.'
    };
  }

  if (!user) {
    return {
      status: 'anonymous',
      user: null,
      message: null
    };
  }

  const db = supabase.schema('public');

  const { data: profile, error: profileError } = await db
    .from('usuarios')
    .select('id, telefono, nombre_completo, nombre, apellido, email, ciudad, zona, mostrar_telefono, foto_perfil')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    return {
      status: 'unavailable',
      user: null,
      message: 'No pudimos consultar el perfil de onboarding.'
    };
  }

  // Any user may have a store (optional); es_vendedor is no longer read.
  let storeSlug: string | null = null;

  if (profile) {
    const { data: store, error: storeError } = await db
      .from('tiendas')
      .select('slug')
      .eq('usuario_id', user.id)
      .maybeSingle();

    // The store is optional: a failed lookup must not sign the user out.
    if (storeError) {
      console.error('getCurrentUser: no se pudo consultar la tienda', storeError);
    } else {
      storeSlug = store?.slug ?? null;
    }
  }

  return {
    status: 'authenticated',
    message: null,
    user: {
      id: user.id,
      phone: fromBoliviaE164(user.phone),
      profile: profile
        ? {
            id: profile.id,
            phone: profile.telefono,
            fullName: profile.nombre_completo,
            nombre: profile.nombre,
            apellido: profile.apellido,
            email: profile.email,
            ciudad: profile.ciudad,
            zona: profile.zona,
            mostrarTelefono: profile.mostrar_telefono,
            fotoPerfil: profile.foto_perfil,
            storeSlug
          }
        : null
    }
  };
}
