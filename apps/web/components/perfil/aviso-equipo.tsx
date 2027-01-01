import { AvisoCerrable } from '@/components/avisos-remata/aviso-cerrable';
import { leerSituacion } from '@/lib/avisos-remata/leer';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const TEXTOS: Record<string, string> = {
  equipo_sumado: 'Te sumaron al equipo de Remata.',
  equipo_cambiado: 'Cambiaron tus permisos en el equipo de Remata.',
  equipo_quitado: 'Te quitaron del equipo de Remata.',
};

export async function AvisoEquipo() {
  const db = await createServerSupabaseClient().catch(() => null);
  const equipo = db ? (await leerSituacion(db))?.equipo : null;
  const texto = equipo?.accion ? TEXTOS[equipo.accion] : undefined;
  if (!equipo || !texto) return null;
  return (
    <AvisoCerrable id={`equipo:${equipo.desde}`}>
      <p className="font-bold">{texto}</p>
      {equipo.motivo && <p className="text-sm [overflow-wrap:anywhere]">Motivo: “{equipo.motivo}”</p>}
    </AvisoCerrable>
  );
}
