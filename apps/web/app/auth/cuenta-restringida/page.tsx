import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { ApelacionAceptada, ApelarDecision, CuentaRestringida, CuentaSinComprobar } from '@/components/avisos-remata/cuenta-restringida';
import { leerMiApelacion } from '@/lib/apelaciones/leer';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { isAllowedAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import { correoActivo } from '@/lib/correo/enviar';
import { leerSituacion } from '@/lib/avisos-remata/leer';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const SIN_SESION = ['AuthSessionMissingError', 'AuthInvalidJwtError'];

export default async function CuentaRestringidaPage({ searchParams }: { searchParams: Promise<{ redirect?: string | string[]; apelar?: string | string[] }> }) {
  const { redirect: pedido, apelar } = await searchParams;
  const destino = typeof pedido === 'string' && isAllowedAuthRedirect(pedido) ? pedido : '/';
  const db = await createServerSupabaseClient();
  if (!db) redirect(destino as Route);

  const volver = buildAuthPath('/auth/cuenta-restringida', destino);
  const sinComprobar = <CuentaSinComprobar reintentar={volver} />;
  let habilitada: unknown;
  let usuarioId: string | undefined;
  try {
    const { data, error } = await db.auth.getUser();
    if (error && !SIN_SESION.includes(error.name)) return sinComprobar;
    usuarioId = data.user?.id;
    if (usuarioId) {
      const salida = await db.rpc('mi_cuenta_remata_habilitada');
      habilitada = salida.error ? null : salida.data;
    }
  } catch (error) {
    console.error('cuenta restringida: no se pudo comprobar', error instanceof Error ? error.name : error);
    return sinComprobar;
  }
  if (!usuarioId) redirect(buildAuthPath('/auth', destino));
  if (habilitada === true) {
    const apelacion = (await leerMiApelacion(db))?.apelacion;
    if (apelacion?.estado !== 'habilitada') redirect(destino as Route);
    return <ApelacionAceptada apelacion={apelacion} continuar={destino} ahora={Date.now()} />;
  }
  if (habilitada !== false) return sinComprobar;

  const [situacion, mia] = await Promise.all([leerSituacion(db), leerMiApelacion(db)]);
  if (apelar && mia?.puede_apelar && mia.decision_id !== null) {
    return <ApelarDecision usuarioId={usuarioId} decisionId={mia.decision_id} motivo={mia.motivo} volver={volver}
      correo={correoActivo() ? mia.correo ?? '' : undefined} />;
  }
  const cuenta = situacion?.cuenta;
  const estado = cuenta?.estado === 'en_revision' || cuenta?.estado === 'baneada' ? cuenta.estado : 'restringida';
  // El último evento solo explica el estado actual si es el mismo.
  return (
    <CuentaRestringida estado={estado} motivo={cuenta?.accion === estado ? cuenta.motivo : null} mia={mia}
      apelar={`${volver}${volver.includes('?') ? '&' : '?'}apelar=1`} conCorreo={correoActivo()} ahora={Date.now()} />
  );
}
