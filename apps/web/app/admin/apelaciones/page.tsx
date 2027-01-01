import { Check } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DetalleApelacion, ListaApelaciones } from '@/components/admin/apelaciones';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { leerPendientes } from '@/lib/admin/pendientes';
import { TITULO_PAGINA } from '@/lib/admin/secciones';
import { rutaApelaciones } from '@/lib/apelaciones/ruta';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Apelaciones | Remata', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ ver?: string | string[]; id?: string | string[] }> };

export default async function ApelacionesPage({ searchParams }: Props) {
  if (!await exigirSeccion('apelaciones')) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const params = await searchParams;
  const respondidas = params.ver === 'respondidas';
  const id = typeof params.id === 'string' && /^[0-9a-f-]{36}$/i.test(params.id) ? params.id : '';

  const [filas, detalle, pendientes] = await Promise.all([
    admin.apelaciones(respondidas).then(({ data, error }) => (!error && data?.ok ? data.apelaciones ?? [] : null)),
    id ? admin.apelacion(id).then(({ data, error }) => (!error && data?.ok ? data.apelacion ?? null : null)) : null,
    leerPendientes(),
  ]);
  const ahora = Date.now();
  const total = pendientes?.apelaciones?.total;
  const pestana = (deRespondidas: boolean, texto: string) => (
    <Link href={rutaApelaciones(deRespondidas)} aria-current={respondidas === deRespondidas ? 'page' : undefined}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-bold ${respondidas === deRespondidas ? 'border-remata-ink bg-remata-ink text-white' : 'border-remata-control-outline bg-white'}`}>
      {respondidas === deRespondidas && <Check size={16} aria-hidden="true" />}{texto}
    </Link>
  );

  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Apelaciones</h1>
      <nav aria-label="Ver apelaciones" className={`${id ? 'hidden lg:flex' : 'flex'} flex-wrap gap-2`}>
        {pestana(false, total === undefined ? 'Pendientes' : `Pendientes (${total})`)}
        {pestana(true, 'Respondidas')}
      </nav>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        {/* En el celular el detalle es una pantalla aparte. */}
        <div className={`${id ? 'hidden lg:block' : ''} min-w-0`}>
          {!filas ? <p role="alert">No pudimos cargar las apelaciones. Volvé a cargar la página.</p>
            : !filas.length ? (
              <div className="grid justify-items-start gap-2 rounded-2xl border border-remata-line p-4">
                <Check size={20} aria-hidden="true" />
                <p className="font-bold">{respondidas ? 'Todavía no hay apelaciones respondidas' : 'No hay apelaciones por responder'}</p>
                {!respondidas && <p className="text-sm text-remata-secondary">Cuando alguien apele, va a aparecer acá y en el Inicio.</p>}
              </div>
            ) : (
              <>
                <ListaApelaciones filas={filas} respondidas={respondidas} id={id} ahora={ahora} />
                {filas.length === 100 && <p className="pt-3 text-sm text-remata-secondary">Se muestran las primeras 100.</p>}
              </>
            )}
        </div>
        {id && (
          <div className="flex min-w-0 flex-col gap-2">
            <Link href={rutaApelaciones(respondidas)} className="inline-flex min-h-11 w-max items-center text-sm font-bold underline lg:hidden">Volver a las apelaciones</Link>
            {detalle ? <DetalleApelacion key={id} apelacion={detalle} ahora={ahora} />
              : <p role="alert">No pudimos cargar la apelación. Volvé a cargar la página.</p>}
          </div>
        )}
      </div>
    </main>
  );
}
