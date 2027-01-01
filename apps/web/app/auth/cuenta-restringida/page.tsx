import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { CuentaRestringida, CuentaSinComprobar } from '@/components/avisos-remata/cuenta-restringida';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { isAllowedAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import { leerSituacion } from '@/lib/avisos-remata/leer';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const SIN_SESION = ['AuthSessionMissingError', 'AuthInvalidJwtError'];

export default async function CuentaRestringidaPage({ searchParams }: { searchParams: Promise<{ redirect?: string | string[] }> }) {
  const pedido = (await searchParams).redirect;
  const destino = typeof pedido === 'string' && isAllowedAuthRedirect(pedido) ? pedido : '/';
  const db = await createServerSupabaseClient();
  if (!db) redirect(destino as Route);

  const sinComprobar = <CuentaSinComprobar reintentar={buildAuthPath('/auth/cuenta-restringida', destino)} />;
  let habilitada: unknown;
  let sinSesion = false;
  try {
    const { data, error } = await db.auth.getUser();
    if (error && !SIN_SESION.includes(error.name)) return sinComprobar;
    sinSesion = !data.user;
    if (!sinSesion) {
      const salida = await db.rpc('mi_cuenta_remata_habilitada');
      habilitada = salida.error ? null : salida.data;
    }
  } catch (error) {
    console.error('cuenta restringida: no se pudo comprobar', error instanceof Error ? error.name : error);
    return sinComprobar;
  }
  if (sinSesion) redirect(buildAuthPath('/auth', destino));
  if (habilitada === true) redirect(destino as Route);
  if (habilitada !== false) return sinComprobar;

  const cuenta = (await leerSituacion(db))?.cuenta;
  const estado = cuenta?.estado === 'en_revision' || cuenta?.estado === 'baneada' ? cuenta.estado : 'restringida';
  // El último evento solo explica el estado actual si es el mismo.
  return <CuentaRestringida estado={estado} motivo={cuenta?.accion === estado ? cuenta.motivo : null} />;
}
