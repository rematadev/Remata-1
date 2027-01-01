import { AvisoCerrable } from '@/components/avisos-remata/aviso-cerrable';
import { avisoCuentaHabilitada } from '@/components/avisos-remata/cuenta-habilitada';
import { leerSituacion } from '@/lib/avisos-remata/leer';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const TEXTOS: Record<string, string> = {
  equipo_sumado: 'Te sumaron al equipo de Remata.',
  equipo_cambiado: 'Cambiaron tus permisos en el equipo de Remata.',
  equipo_quitado: 'Te quitaron del equipo de Remata.',
};

/** Lo que Remata decidió sobre la cuenta y su lugar en el equipo. */
export async function AvisosCuenta() {
  const db = await createServerSupabaseClient().catch(() => null);
  const situacion = db && (await leerSituacion(db));
  const habilitada = db && (await avisoCuentaHabilitada(db, situacion?.cuenta));
  const equipo = situacion?.equipo;
  const texto = equipo?.accion ? TEXTOS[equipo.accion] : undefined;
  return (
    <>
      {habilitada}
      {equipo && texto && (
        <AvisoCerrable id={`equipo:${equipo.desde}`}>
          <p className="font-bold">{texto}</p>
          {equipo.motivo && <p className="text-sm [overflow-wrap:anywhere]">Motivo: “{equipo.motivo}”</p>}
        </AvisoCerrable>
      )}
    </>
  );
}
