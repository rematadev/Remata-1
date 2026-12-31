import Link from 'next/link';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { CierresFallidos } from '@/components/admin/cierres-fallidos';
import { TagsLives } from '@/components/admin/tags-lives';
import { consultasAdmin } from '@/lib/admin/consultas';
import { limpiarCanalesFinalizados } from '@/lib/lives/canales';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Administración | Remata', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export default async function AdminPage({ searchParams }: Props) {
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  // Las restricciones se aplican fuera de la web: aquí se cortan los streams que dejaron.
  after(() => limpiarCanalesFinalizados());
  const { q } = await searchParams;
  const texto = (Array.isArray(q) ? q.find(valor => valor.trim()) : q)?.trim().slice(0, 120) ?? '';
  if (Array.isArray(q) && !texto) {
    return <main className="container-shell py-8"><p role="alert">Los filtros están vacíos.</p><Link href="/admin">Volver a Administración</Link></main>;
  }
  const [cuentas, historial, tags, cierres] = await Promise.all([
    admin.cuentas(texto), admin.historial(), admin.tags(), admin.cierres(),
  ]);
  const fila = 'break-words border-b border-remata-stone/20 py-4';

  return (
    <main className="container-shell max-w-4xl space-y-8 py-8 text-remata-ink">
      <header>
        <Link className="underline" href="/perfil">Mi perfil</Link>
        <h1 className="mt-3 text-3xl font-extrabold">Administración</h1>
        <Link className="mr-6 mt-2 inline-flex min-h-11 items-center font-semibold underline" href="/admin/pagos">Pagos</Link>
        <Link className="mt-2 inline-flex min-h-11 items-center font-semibold underline" href="/admin/verificaciones">Verificaciones</Link>
      </header>
      <CierresFallidos cierres={cierres.error || !cierres.data?.ok ? null : cierres.data.cierres ?? []} />
      <section aria-labelledby="cuentas">
        <h2 id="cuentas" className="text-xl font-bold">Cuentas</h2>
        <form className="my-4 flex flex-wrap gap-2">
          <input name="q" defaultValue={texto} maxLength={120} aria-label="Buscar por nombre, usuario o ID"
            placeholder="Nombre, usuario o ID" className="min-w-0 flex-1 rounded-xl border border-remata-stone/30 bg-white px-3 py-3" />
          <button className="rounded-xl bg-remata-ink px-5 py-3 font-bold text-white">Buscar</button>
        </form>
        {Array.isArray(q) && <p role="status">Se usó el primer término no vacío y se ignoraron los demás.</p>}
        {cuentas.error ? <p role="alert">No pudimos cargar las cuentas.</p> : (
          <>
            <p>{cuentas.data?.length ? 'Se muestran hasta 50 resultados.' : 'No encontramos cuentas.'}</p>
            {cuentas.data?.map(c => (
              <article key={c.id} className={fila}>
                <strong>{c.nombre}</strong> {c.usuario && `@${c.usuario}`} · {c.estado.replaceAll('_', ' ')}
                <small className="block">ID: {c.id}</small>
              </article>
            ))}
          </>
        )}
      </section>
      <TagsLives lives={tags.error || !tags.data?.ok ? null : tags.data.lives ?? []} />
      <section aria-labelledby="historial">
        <h2 id="historial" className="text-xl font-bold">Historial · últimas 100 acciones</h2>
        {historial.error ? <p role="alert">No pudimos cargar el historial.</p> : !historial.data?.length ? (
          <p>Todavía no hay acciones registradas.</p>
        ) : historial.data.map((e, i) => (
          <article key={`${e.creado_en}-${i}`} className={fila}>
            <strong>{e.accion}</strong> · {new Date(e.creado_en).toLocaleString('es-BO', { timeZone: 'America/La_Paz' })}
            <p>{e.motivo}</p>
            <small>{e.objetivo_tipo}: {e.objetivo_id} · Responsable: {e.actor_id}</small>
          </article>
        ))}
      </section>
    </main>
  );
}
