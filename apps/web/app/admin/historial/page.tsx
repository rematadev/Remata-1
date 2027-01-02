import { redirect } from 'next/navigation';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { Historial } from '@/components/admin/historial';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { puede, TITULO_PAGINA } from '@/lib/admin/secciones';
import { ACCIONES, SOLO_MODERACION, rangoLaPaz } from '@/lib/admin/textos';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Historial | Remata', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const campo = 'min-h-11 w-full min-w-0 rounded-xl border border-remata-control-outline bg-white px-2 font-normal';
const rotulo = 'flex min-w-0 flex-col gap-1 text-sm font-bold';

export default async function HistorialPage({ searchParams }: Props) {
  const niveles = await exigirSeccion('historial');
  if (!niveles) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const params = await searchParams;
  const uno = (clave: string) => [params[clave]].flat()[0] ?? '';
  const persona = /^[0-9a-f-]{36}$/i.test(uno('persona')) ? uno('persona') : '';
  const accion = uno('accion') in ACCIONES ? uno('accion') : '';
  const rango = rangoLaPaz(uno('desde'), uno('hasta'));
  const args = { p_persona: persona || null, p_accion: accion || null, ...rango };
  const [historial, personas] = await Promise.all([admin.historial(args), admin.personasHistorial()]);
  const desde = rango.p_desde ? uno('desde') : '';
  const hasta = rango.p_hasta ? uno('hasta') : '';

  return (
    <main className="container-shell flex max-w-4xl flex-col gap-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Historial</h1>
      <form key={`${persona}|${accion}|${desde}|${hasta}`} action="/admin/historial" className="grid grid-cols-2 gap-2 md:grid-cols-5 md:items-end">
        <label className={rotulo}>Persona del equipo
          <select name="persona" defaultValue={persona} className={campo}>
            <option value="">Todas</option>
            {personas.data?.personas?.map((p) => <option key={p.id} value={p.id}>{p.nombre || `@${p.usuario}`}</option>)}
          </select>
        </label>
        <label className={rotulo}>Acción
          <select name="accion" defaultValue={accion} className={campo}>
            <option value="">Todas</option>
            {Object.entries(ACCIONES).filter(([clave]) => !['pagar_vendedor', 'devolver_comprador'].includes(clave)
              && (!SOLO_MODERACION.includes(clave) || puede(niveles, 'denuncias')))
              .map(([clave, texto]) => <option key={clave} value={clave}>{texto}</option>)}
          </select>
        </label>
        <label className={rotulo}>Desde<input type="date" name="desde" defaultValue={desde} className={campo} /></label>
        <label className={rotulo}>Hasta<input type="date" name="hasta" defaultValue={hasta} className={campo} /></label>
        <button className="min-h-11 rounded-full bg-remata-ink px-5 font-bold text-white">Filtrar</button>
      </form>
      {(personas.error || !personas.data?.ok) && <p role="status" className="text-sm">No pudimos cargar la lista de personas.</p>}
      {historial.error ? <p role="alert">No pudimos cargar el historial. Volvé a cargar la página.</p> : (
        <Historial key={JSON.stringify(args)} inicial={historial.data ?? []} args={args}
          filtrado={!!(persona || accion || desde || hasta)} />
      )}
    </main>
  );
}
