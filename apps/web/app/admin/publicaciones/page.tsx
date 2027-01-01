import Link from 'next/link';
import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { Publicaciones, type Publicacion } from '@/components/admin/publicaciones';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { TITULO_PAGINA } from '@/lib/admin/secciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Publicaciones | Remata', robots: { index: false, follow: false } };

const CHIPS: [string | null, string][] = [
  [null, 'Todas'], ['activa', 'Activas'], ['oculta', 'Ocultas'], ['frenada', 'Frenadas'], ['cancelada', 'Canceladas'], ['vendida', 'Vendidas'],
];
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PublicacionesPage({ searchParams }: Props) {
  if (!(await exigirSeccion('publicaciones'))) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const params = await searchParams;
  const uno = (clave: string) => [params[clave]].flat()[0]?.trim() ?? '';
  const filtros = {
    q: uno('q').slice(0, 120),
    estado: CHIPS.find(([e]) => e && e === uno('estado'))?.[0] ?? null,
    usuario: /^[0-9a-f-]{36}$/i.test(uno('usuario')) ? uno('usuario') : null,
  };
  const { data, error } = await admin.publicaciones(filtros.q || null, filtros.estado, filtros.usuario);
  const filas = !error && data?.ok ? (data.publicaciones as Publicacion[] | undefined) ?? [] : null;
  const ruta = (cambios: Partial<typeof filtros>) => {
    const p = new URLSearchParams(Object.entries({ ...filtros, ...cambios }).filter((e): e is [string, string] => !!e[1]));
    return `/admin/publicaciones${p.size ? `?${p}` : ''}` as Route;
  };
  const persona = filas?.[0];

  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Publicaciones</h1>
      <form className="flex flex-wrap gap-2">
        {filtros.estado && <input type="hidden" name="estado" value={filtros.estado} />}
        {filtros.usuario && <input type="hidden" name="usuario" value={filtros.usuario} />}
        <input name="q" defaultValue={filtros.q} maxLength={120} aria-label="Título o usuario de quien vende"
          placeholder="Título o usuario" className="min-h-11 min-w-0 flex-1 rounded-xl border border-remata-control-outline bg-white px-3" />
        <button className="min-h-11 rounded-full bg-remata-ink px-5 font-bold text-white">Buscar</button>
      </form>
      <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
        {CHIPS.map(([estado, texto]) => (
          <Link key={texto} href={ruta({ estado })} aria-current={filtros.estado === estado ? 'true' : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold ${filtros.estado === estado ? 'border-remata-ink bg-remata-ink text-white' : 'border-remata-control-outline'}`}>
            {filtros.estado === estado && <span aria-hidden="true">✓&nbsp;</span>}{texto}
          </Link>
        ))}
      </nav>
      {filtros.usuario && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm">
          <span>Solo las de {persona?.vendedor_usuario ? `@${persona.vendedor_usuario}` : persona?.vendedor_nombre ?? 'la cuenta elegida'}.</span>
          <Link href={ruta({ usuario: null })} className="inline-flex min-h-11 items-center font-bold underline">Ver las de todas las cuentas</Link>
        </p>
      )}
      {filas ? <Publicaciones key={ruta({})} inicial={filas} filtros={filtros} />
        : <p role="alert">No pudimos cargar las publicaciones. Volvé a cargar la página.</p>}
    </main>
  );
}
