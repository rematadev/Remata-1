import { AvisoCerrable } from '@/components/avisos-remata/aviso-cerrable';
import { Motivo } from '@/components/avisos-remata/motivo';
import { avisoCuentaHabilitada } from '@/components/avisos-remata/cuenta-habilitada';
import { leerSituacion } from '@/lib/avisos-remata/leer';
import { fechaBolivia } from '@/lib/fechas';
import type { PerfilModerado } from '@/lib/perfil-moderado';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const TEXTOS: Record<string, string> = {
  equipo_sumado: 'Te sumaron al equipo de Remata.',
  equipo_cambiado: 'Cambiaron tus permisos en el equipo de Remata.',
  equipo_quitado: 'Te quitaron del equipo de Remata.',
};

/** Lo que Remata decidió sobre la cuenta y su lugar en el equipo. */
export async function AvisosCuenta(moderado?: PerfilModerado | null) {
  const db = await createServerSupabaseClient().catch(() => null);
  const situacion = db && (await leerSituacion(db));
  const habilitada = db && (await avisoCuentaHabilitada(db, situacion?.cuenta));
  const equipo = situacion?.equipo;
  const texto = equipo?.accion ? TEXTOS[equipo.accion] : undefined;
  return (
    <>
      {habilitada}
      {([
        ['foto', 'Remata quitó tu foto', 'Podés subir otra', moderado?.foto],
        ['nombre', 'Remata corrigió tu nombre', 'Podés cambiarlo', moderado?.nombre],
      ] as const).map(([campo, titulo, puede, aviso]) => aviso && (
        <AvisoCerrable key={campo} id={`${campo}:${aviso.en}`}>
          <p className="font-bold">{titulo}</p>
          <Motivo titulo="Motivo" texto={`“${aviso.motivo}”`} />
          <p className="text-sm">{puede} desde el {fechaBolivia(aviso.hasta, { day: 'numeric', month: 'long' })}.</p>
        </AvisoCerrable>
      ))}
      {equipo && texto && (
        <AvisoCerrable id={`equipo:${equipo.desde}`}>
          <p className="font-bold">{texto}</p>
          {equipo.motivo && <p className="text-sm [overflow-wrap:anywhere]">Motivo: “{equipo.motivo}”</p>}
        </AvisoCerrable>
      )}
    </>
  );
}
