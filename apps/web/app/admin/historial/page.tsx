import { redirect } from 'next/navigation';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { TITULO_PAGINA } from '@/lib/admin/secciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Historial | Remata', robots: { index: false, follow: false } };

const ACCIONES: Record<string, string> = {
  equipo_sumado: 'Sumó al equipo', equipo_cambiado: 'Cambió el nivel', equipo_quitado: 'Quitó del equipo',
};

export default async function HistorialPage() {
  if (!(await exigirSeccion('historial'))) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const historial = await admin.historial();

  return (
    <main className="container-shell max-w-4xl space-y-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Historial</h1>
      <p className="text-sm text-remata-secondary">Últimas 100 acciones. El historial no se puede editar ni borrar.</p>
      {historial.error ? <p role="alert">No pudimos cargar el historial.</p> : !historial.data?.length ? (
        <p>Todavía no hay acciones registradas.</p>
      ) : historial.data.map((e, i) => (
        <article key={`${e.creado_en}-${i}`} className="break-words border-b border-remata-line py-4">
          <strong>{ACCIONES[e.accion] ?? e.accion.replaceAll('_', ' ')}</strong> · {new Date(e.creado_en).toLocaleString('es-BO', { timeZone: 'America/La_Paz' })}
          <p>{e.motivo}</p>
          <small>{e.objetivo_tipo}: {e.objetivo_id} · Responsable: {e.actor_id}</small>
        </article>
      ))}
    </main>
  );
}
