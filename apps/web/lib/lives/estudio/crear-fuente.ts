import type { ClienteLives } from '@/lib/lives/feed/fuente-supabase';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { almacenEstudioModeracionMock, guardarLiveModeracionMock, mensajesModeracionMock, observarModeracionMock } from '@/lib/lives/moderadores/mock';
import { crearFuenteEstudioMock } from './fuente-mock';
import { crearFuenteEstudioSupabase, type AccionesLive } from './fuente-supabase';
import type { FuenteEstudio } from './types';

/** null: producción sin Supabase. Nunca datos de muestra ahí. */
export function crearFuente(userId: string | null, acciones: AccionesLive): FuenteEstudio | null {
  const cliente = createBrowserSupabaseClient();
  if (cliente) return userId ? crearFuenteEstudioSupabase(cliente as unknown as ClienteLives, userId, acciones) : null;
  return process.env.NODE_ENV === 'production' ? null : crearFuenteEstudioMock({ almacen: almacenEstudioModeracionMock,
    // En desarrollo, /lives/estudio?pagos=qr muestra el modo con QR.
    conQr: new URLSearchParams(window.location.search).get('pagos') === 'qr', moderacion: {
    guardar: guardarLiveModeracionMock, mensajes: mensajesModeracionMock, observar: observarModeracionMock,
  } });
}
