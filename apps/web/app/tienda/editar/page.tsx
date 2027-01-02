import { redirect } from 'next/navigation';
import { fechaBolivia } from '@/lib/fechas';
import { Motivo } from '@/components/avisos-remata/motivo';
import { leerPerfilModerado } from '@/lib/perfil-moderado';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { resolveAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import { getTiendaPorSlug, getVendedorStats } from '@/lib/subastas/queries';
import { formatPrecio } from '@/lib/subastas/format';
import { CrearTiendaForm } from './crear-tienda-form';
import { EditStoreForm } from './edit-store-form';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

type EditarTiendaPageProps = {
  searchParams: Promise<{ redirect?: string; creada?: string; vinculadas?: string }>;
};

export default async function EditarTiendaPage({ searchParams }: EditarTiendaPageProps) {
  const params = await searchParams;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/tienda/editar');
  }

  if (!currentUser.user.profile) {
    redirect('/auth/completar-perfil?redirect=/tienda/editar');
  }

  const profile = currentUser.user.profile;
  const storeSlug = profile.storeSlug;

  // The store is optional (S2): offer to create it or skip it.
  if (!storeSlug) {
    return (
      <main className="container-shell py-8">
        <div className="mx-auto max-w-md">
          <div className="text-center">
            <p className="text-4xl" aria-hidden="true">🏪</p>
            <h1 className="mt-4 text-2xl font-extrabold text-remata-ink">Crear mi tienda</h1>
            <p className="mt-2 text-sm text-remata-stone">
              La tienda es opcional: podés publicar subastas sin una.
            </p>
            <p className="mt-1 text-sm text-remata-stone">
              Con una tienda tenés una página pública en /tiendas/tu-nombre-corto con todas tus subastas.
            </p>
          </div>
          <section className="mt-6 rounded-2xl border border-black/[0.06] bg-white p-5 sm:p-6">
            <CrearTiendaForm salirHref={resolveAuthRedirect(params.redirect)} />
          </section>
        </div>
      </main>
    );
  }

  const mensajeCreada =
    params.creada === '1'
      ? `Tu tienda quedó creada.${params.vinculadas === '1' ? ' Tus subastas ya aparecen en ella.' : ''}`
      : null;
  const [stats, tienda, moderado] = await Promise.all([
    getVendedorStats(currentUser.user.id), getTiendaPorSlug(storeSlug), leerPerfilModerado(),
  ]);
  const oculta = moderado?.tienda;

  const miembro = tienda && fechaBolivia(tienda.creadaEn, { month: 'long', year: 'numeric' });

  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Mi tienda
          </h1>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/tiendas/${encodeURIComponent(storeSlug)}` as Route}
              className="button-secondary px-4 text-xs"
            >
              Ver mi tienda pública
            </Link>
            <Link href="/vender" className="button-secondary px-4 text-xs">
              Panel de ventas
            </Link>
          </div>
        </div>

        {mensajeCreada && (
          <div role="status" className="feedback-success mt-4">
            {mensajeCreada}
          </div>
        )}

        {/* Preview card */}
        <section className="mt-6 flex items-center gap-4 rounded-2xl border border-black/[0.06] bg-white p-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-remata-orange/10 text-2xl font-extrabold text-remata-orange">
            {profile.fullName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold text-remata-ink">
              {profile.fullName}
            </p>
            <p className="text-sm font-medium text-remata-orange">
              @{storeSlug}
            </p>
            {miembro && (
              <p className="mt-0.5 text-xs text-remata-stone">
                Miembro desde {miembro}
              </p>
            )}
          </div>
          {/* Mini stats */}
          <div className="hidden shrink-0 gap-4 sm:flex">
            <div className="text-center">
              <p className="text-lg font-extrabold text-remata-ink">{stats.subastasActivas}</p>
              <p className="text-xs text-remata-stone">Activas</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-extrabold text-remata-ink">{stats.subastasFinalizadas}</p>
              <p className="text-xs text-remata-stone">Vendidas</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-extrabold text-emerald-700">{formatPrecio(stats.ingresosTotales)}</p>
              <p className="text-xs text-remata-stone">Ingresos</p>
            </div>
          </div>
        </section>

        {/* Formulario de edición */}
        <section className="mt-4 rounded-2xl border border-black/[0.06] bg-white p-5 sm:p-6">
          {oculta ? (
            <div role="status" className="grid gap-3">
              <h2 className="font-bold text-remata-ink">Remata ocultó tu tienda</h2>
              <Motivo titulo="Motivo" texto={`“${oculta.motivo}”`} />
              <p className="text-sm">Nadie más la ve. Tus subastas y lives siguen funcionando.</p>
              <p className="text-sm font-semibold">
                {oculta.por_revisar ? 'Remata la va a revisar.' : 'Cuando la cambies, Remata la revisa antes de mostrarla.'}
              </p>
            </div>
          ) : (
            <>
              <h2 className="text-sm font-bold text-remata-ink">Datos de la tienda</h2>
              <p className="mt-0.5 text-xs text-remata-stone">
                Estos datos se muestran en tu tienda pública y en tus subastas.
              </p>
            </>
          )}
          <div className="mt-5">
            <EditStoreForm currentSlug={storeSlug} oculta={!!oculta} />
          </div>
        </section>

        {/* Info adicional */}
        <section className="mt-4 rounded-2xl border border-black/[0.06] bg-white p-5">
          <h2 className="text-sm font-bold text-remata-ink">Información de cuenta</h2>
          <dl className="mt-3 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <dt className="text-xs text-remata-stone">Subastas publicadas</dt>
              <dd className="text-sm font-medium text-remata-ink">
                {stats.subastasActivas + stats.subastasFinalizadas + stats.subastasCanceladas}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-xs text-remata-stone">Pujas recibidas</dt>
              <dd className="text-sm font-medium text-remata-ink">{stats.totalPujas}</dd>
            </div>
          </dl>
        </section>

        {/* Danger zone */}
        <section className="mt-4 rounded-2xl border border-red-200/60 bg-red-50/40 p-5">
          <h2 className="text-sm font-bold text-red-800">Zona peligrosa</h2>
          <p className="mt-1 text-xs text-red-700">
            Desactivar tu tienda oculta todos tus productos del feed y las búsquedas.
          </p>
          <button
            disabled
            className="mt-3 rounded-full border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-600 opacity-60"
            title="Disponible próximamente"
          >
            Desactivar tienda
          </button>
          <p className="mt-1 text-xs text-remata-stone">Próximamente</p>
        </section>
      </div>
    </main>
  );
}
