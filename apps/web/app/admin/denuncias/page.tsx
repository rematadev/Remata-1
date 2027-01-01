import { Check } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DetalleDenuncia, ListaDenuncias, type Denuncia } from '@/components/admin/denuncias';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { leerPendientes } from '@/lib/admin/pendientes';
import { TITULO_PAGINA } from '@/lib/admin/secciones';
import { rutaDenuncias, TIPOS } from '@/lib/denuncias/modelo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Denuncias | Remata', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Admin = NonNullable<Awaited<ReturnType<typeof consultasAdmin>>>;

const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

/** Si otra persona la resolvió mientras tanto, trae esa decisión. */
async function leer(admin: Admin, tipo: string, id: string, resolucion: string | null): Promise<Denuncia | 'ninguna' | null> {
  const { data, error } = await admin.denuncia(tipo, id, resolucion);
  if (!error && data?.ok) return data.denuncia ?? null;
  if (error || data?.codigo !== 'NO_ENCONTRADA') return null;
  return data.resolucion_id ? leer(admin, tipo, id, data.resolucion_id) : 'ninguna';
}

export default async function DenunciasPage({ searchParams }: Props) {
  if (!await exigirSeccion('denuncias')) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const params = await searchParams;
  const resueltas = params.ver === 'resueltas';
  const tipo = TIPOS.find((t) => t === params.tipo);
  const id = uuid(params.id);
  const abierta = tipo && id ? { tipo, id, resolucion: uuid(params.r) } : null;

  const [filas, detalle, pendientes] = await Promise.all([
    admin.denuncias(resueltas).then(({ data, error }) => (!error && data?.ok ? data.denuncias ?? [] : null)),
    abierta && leer(admin, abierta.tipo, abierta.id, abierta.resolucion),
    leerPendientes(),
  ]);
  const ahora = Date.now();
  const total = pendientes?.denuncias?.total;
  const pestana = (deResueltas: boolean, texto: string) => (
    <Link href={rutaDenuncias(deResueltas)} aria-current={resueltas === deResueltas ? 'page' : undefined}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-bold ${resueltas === deResueltas ? 'border-remata-ink bg-remata-ink text-white' : 'border-remata-control-outline bg-white'}`}>
      {resueltas === deResueltas && <Check size={16} aria-hidden="true" />}{texto}
    </Link>
  );

  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Denuncias</h1>
      <nav aria-label="Ver denuncias" className={`${abierta ? 'hidden lg:flex' : 'flex'} flex-wrap gap-2`}>
        {pestana(false, total === undefined ? 'Pendientes' : `Pendientes (${total})`)}
        {pestana(true, 'Resueltas')}
      </nav>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        {/* En el celular el detalle es una pantalla aparte. */}
        <div className={`${abierta ? 'hidden lg:block' : ''} min-w-0`}>
          {!filas ? <p role="alert">No pudimos cargar las denuncias. Volvé a cargar la página.</p>
            : !filas.length ? (
              <div className="grid justify-items-start gap-2 rounded-2xl border border-remata-line p-4">
                <Check size={20} aria-hidden="true" />
                <p className="font-bold">{resueltas ? 'Todavía no hay denuncias resueltas' : 'No hay denuncias por revisar'}</p>
                {!resueltas && <p className="text-sm text-remata-secondary">Cuando alguien denuncie algo, va a aparecer acá y en el Inicio.</p>}
              </div>
            ) : (
              <>
                <ListaDenuncias filas={filas} resueltas={resueltas} abierta={abierta} ahora={ahora} />
                {filas.length === 100 && <p className="pt-3 text-sm text-remata-secondary">Se muestran las primeras 100.</p>}
              </>
            )}
        </div>
        {abierta && (
          <div className="flex min-w-0 flex-col gap-2">
            <Link href={rutaDenuncias(resueltas)} className="inline-flex min-h-11 w-max items-center text-sm font-bold underline lg:hidden">Volver a las denuncias</Link>
            {detalle === 'ninguna' ? <p>No hay denuncias para ver acá.</p>
              : detalle ? <DetalleDenuncia key={`${abierta.tipo}${abierta.id}${abierta.resolucion}`} denuncia={detalle} ahora={ahora} />
                : <p role="alert">No pudimos cargar las denuncias. Volvé a cargar la página.</p>}
          </div>
        )}
      </div>
    </main>
  );
}
