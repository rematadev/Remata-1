'use server';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { StoreSlugAvailabilityState } from '@/lib/types/auth';
import { storeSlugSchema } from '@/lib/validations/auth/profile';

export async function checkStoreSlugAvailability(input: { slug: string }): Promise<StoreSlugAvailabilityState> {
  const parsedSlug = storeSlugSchema.safeParse(input.slug);

  if (!parsedSlug.success) {
    return {
      status: 'invalid',
      message: parsedSlug.error.issues[0]?.message ?? 'Revisa el slug de tu tienda.',
      normalizedSlug: ''
    };
  }

  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return {
      status: 'error',
      message: 'Podemos validar el formato, pero todavía no hay conexión real para revisar disponibilidad.',
      normalizedSlug: parsedSlug.data
    };
  }

  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: 'error',
      message: 'Necesitas una sesión activa para reservar el nombre de tu tienda.',
      normalizedSlug: parsedSlug.data
    };
  }

  const db = supabase.schema('public');

  // Una tienda oculta no se puede leer pero sigue tomada.
  const { data: disponible, error: storeError } = await db.rpc('tienda_disponible' as never, { p_slug: parsedSlug.data } as never);

  if (storeError) {
    return {
      status: 'error',
      message: 'No pudimos revisar la disponibilidad del nombre en este momento.',
      normalizedSlug: parsedSlug.data
    };
  }

  if (disponible) {
    return {
      status: 'available',
      message: 'Ese nombre está libre para tu tienda.',
      normalizedSlug: parsedSlug.data
    };
  }

  return {
    status: 'taken',
    message: 'Ese nombre ya está ocupado. Prueba con una variante corta.',
    normalizedSlug: parsedSlug.data
  };
}
