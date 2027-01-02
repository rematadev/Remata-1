import Link from 'next/link';
import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { EstadoCuenta, FichaCuenta, type Ficha } from '@/components/admin/cuentas';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { consultasAdmin } from '@/lib/admin/consultas';
import { puede, TITULO_PAGINA } from '@/lib/admin/secciones';
import { fechaCorta } from '@/lib/admin/textos';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cuentas | Remata', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ q?: string | string[]; id?: string | string[] }> };
type Fila = { id: string; nombre: string | null; usuario: string | null; estado: string; detalle?: string };

export default async function CuentasPage({ searchParams }: Props) {
  const niveles = await exigirSeccion('cuentas');
  if (!niveles) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const params = await searchParams;
  const uno = (v?: string | string[]) => [v].flat().find((x) => x?.trim())?.trim() ?? '';
  const texto = uno(params.q).slice(0, 120);
  const id = /^[0-9a-f-]{36}$/i.test(uno(params.id)) ? uno(params.id) : '';

  const modera = niveles.includes('moderador') || niveles.includes('dueno');

  const [filas, ficha, tiendas, yo] = await Promise.all([
    (async (): Promise<Fila[] | null> => {
      if (texto) {
        const { data, error } = await admin.cuentas(texto);
        return error ? null : data ?? [];
      }
      const { data, error } = await admin.cuentasEnRevision();
      return error || !data?.ok ? null : (data.cuentas ?? []).map((c) => ({
        id: c.id, nombre: c.nombre, usuario: c.usuario, estado: 'en_revision',
        detalle: `Desde ${fechaCorta(c.desde)}${c.motivo ? ` · “${c.motivo}”` : ''}`,
      }));
    })(),
    id ? admin.cuenta(id).then(({ data, error }) => (!error && data?.ok ? (data as unknown as Ficha) : null)) : null,
    modera ? admin.tiendasPorRevisar().then(({ data, error }) => (!error && data?.ok ? data.tiendas ?? [] : null)) : [],
    id ? getCurrentUser().then((u) => (u.status === 'authenticated' ? u.user.id : undefined)) : undefined,
  ]);
  // La base solo manda el contenido a quien lo puede moderar.
  const calificaciones = ficha?.cuenta.foto !== undefined && !ficha.cuenta.es_propia
    ? await admin.calificaciones(id).then(({ data, error }) => (!error && data?.ok ? data : null))
    : undefined;
  const ruta = (cuenta?: string) => {
    const p = new URLSearchParams({ ...(texto && { q: texto }), ...(cuenta && { id: cuenta }) });
    return `/admin/cuentas${p.size ? `?${p}` : ''}` as Route;
  };

  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Cuentas</h1>
      {!tiendas && <p role="alert">No pudimos cargar las tiendas por revisar.</p>}
      {!!tiendas?.length && (
        <section aria-labelledby="tiendas-por-revisar" className={`${id ? 'hidden lg:block' : ''} rounded-2xl border border-remata-line p-3`}>
          <h2 id="tiendas-por-revisar" className="font-bold">Tiendas por revisar</h2>
          <ul>
            {tiendas.map((t) => (
              <li key={t.usuario_id}>
                <Link href={ruta(t.usuario_id)} className="flex min-h-11 flex-wrap items-center gap-x-2 [overflow-wrap:anywhere]">
                  <b>{t.nombre || 'Cuenta sin nombre'}</b>
                  <span className="text-sm text-remata-secondary">/tiendas/{t.slug} · antes /tiendas/{t.slug_anterior}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        {/* En el celular la ficha es una pantalla aparte. */}
        <div className={`${id ? 'hidden lg:flex' : 'flex'} min-w-0 flex-col gap-3`}>
          <form className="flex flex-wrap gap-2" action="/admin/cuentas">
            <input name="q" defaultValue={texto} maxLength={120} aria-label="Buscar por nombre, usuario o ID"
              placeholder="Nombre, usuario o ID" className="min-h-11 min-w-0 flex-1 rounded-xl border border-remata-control-outline bg-white px-3" />
            <button className="min-h-11 rounded-full bg-remata-ink px-5 font-bold text-white">Buscar</button>
          </form>
          {!filas ? <p role="alert">No pudimos cargar las cuentas. Volvé a cargar la página.</p> : (
            <>
              <h2 className="text-sm text-remata-secondary">
                {!texto ? (filas.length ? 'Cuentas en revisión' : 'No hay cuentas en revisión.')
                  : !filas.length ? 'No encontramos cuentas.'
                    : filas.length === 50 ? 'Se muestran las primeras 50.' : `${filas.length} ${filas.length === 1 ? 'cuenta encontrada' : 'cuentas encontradas'}`}
              </h2>
              <ul>
                {filas.map((c) => (
                  <li key={c.id} className="border-b border-remata-line">
                    <Link href={ruta(c.id)} aria-current={c.id === id ? 'true' : undefined}
                      className={`flex min-h-14 flex-wrap items-center justify-between gap-2 border-l-4 px-2 py-2 [overflow-wrap:anywhere] ${c.id === id ? 'border-remata-accent bg-remata-surface-muted' : 'border-transparent'}`}>
                      <span className="min-w-0">
                        <b className="block">{c.nombre || 'Cuenta sin nombre'}</b>
                        {c.usuario && <span className="block text-sm text-remata-secondary">@{c.usuario}</span>}
                        {c.detalle && <span className="block text-sm">{c.detalle}</span>}
                      </span>
                      <EstadoCuenta estado={c.estado} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {id && (
          <div className="flex min-w-0 flex-col gap-2">
            <Link href={ruta()} className="inline-flex min-h-11 w-max items-center text-sm font-bold underline lg:hidden">Volver a la búsqueda</Link>
            {ficha ? <FichaCuenta key={id} ficha={ficha} verPublicaciones={puede(niveles, 'publicaciones')}
              calificaciones={calificaciones} esDueno={niveles.includes('dueno')} yo={yo} />
              : <p role="alert">No pudimos cargar la ficha. Volvé a cargar la página.</p>}
          </div>
        )}
      </div>
    </main>
  );
}
