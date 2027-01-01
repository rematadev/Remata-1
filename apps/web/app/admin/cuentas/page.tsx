import Link from 'next/link';
import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { TITULO_PAGINA } from '@/lib/admin/secciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cuentas | Remata', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export default async function CuentasPage({ searchParams }: Props) {
  if (!(await exigirSeccion('cuentas'))) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const { q } = await searchParams;
  const texto = (Array.isArray(q) ? q.find(valor => valor.trim()) : q)?.trim().slice(0, 120) ?? '';
  if (Array.isArray(q) && !texto) {
    return <main className="container-shell py-8"><p role="alert">Los filtros están vacíos.</p><Link className="inline-flex min-h-11 items-center underline" href={'/admin/cuentas' as Route}>Volver a Cuentas</Link></main>;
  }
  const cuentas = await admin.cuentas(texto);

  return (
    <main className="container-shell max-w-4xl space-y-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Cuentas</h1>
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={texto} maxLength={120} aria-label="Buscar por nombre, usuario o ID"
          placeholder="Nombre, usuario o ID" className="min-h-11 min-w-0 flex-1 rounded-xl border border-remata-control-outline bg-white px-3 py-3" />
        <button className="min-h-11 rounded-xl bg-remata-ink px-5 py-3 font-bold text-white">Buscar</button>
      </form>
      {Array.isArray(q) && <p role="status">Se usó el primer término no vacío y se ignoraron los demás.</p>}
      {cuentas.error ? <p role="alert">No pudimos cargar las cuentas.</p> : (
        <div>
          <p>{cuentas.data?.length ? 'Se muestran hasta 50 resultados.' : 'No encontramos cuentas.'}</p>
          {cuentas.data?.map(c => (
            <article key={c.id} className="break-words border-b border-remata-line py-4">
              <strong>{c.nombre}</strong> {c.usuario && `@${c.usuario}`} · {c.estado.replaceAll('_', ' ')}
              <small className="block">ID: {c.id}</small>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
