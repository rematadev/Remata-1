import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getVendedorStats } from '@/lib/subastas/queries';
import { formatPrecio } from '@/lib/subastas/format';
import { EditStoreForm } from './edit-store-form';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

export default async function EditarTiendaPage() {
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/tienda/editar');
  }

  if (!currentUser.user.profile?.isSeller || !currentUser.user.profile.storeSlug) {
    return (
      <main className="container-shell py-8">
        <div className="mx-auto max-w-md text-center">
          <p className="text-4xl">🏪</p>
          <h1 className="mt-4 text-2xl font-extrabold text-remata-ink">
            Todavía no tenés tienda
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Creá tu tienda para empezar a vender en Remata.
          </p>
          <Link
            href={'/auth/completar-perfil?redirect=/tienda/editar' as Route}
            className="button-primary mt-6 inline-flex"
          >
            Crear mi tienda
          </Link>
        </div>
      </main>
    );
  }

  const profile = currentUser.user.profile;
  const stats = await getVendedorStats(currentUser.user.id);

  const miembro = new Date().toLocaleDateString('es-BO', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-2xl">
        {/* Breadcrumb */}
        <nav className="mb-4 flex items-center gap-2 text-xs text-remata-stone">
          <Link href="/vender" className="hover:text-remata-orange">
            Panel
          </Link>
          <span>&rsaquo;</span>
          <span className="font-medium text-remata-ink">Editar tienda</span>
        </nav>

        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Editar tienda
          </h1>
          <Link
            href={`/tiendas/${profile.storeSlug}` as Route}
            className="button-secondary px-4 text-xs"
          >
            Ver tienda pública
          </Link>
        </div>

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
              @{profile.storeSlug}
            </p>
            <p className="mt-0.5 text-xs text-remata-stone">
              Miembro desde {miembro}
            </p>
          </div>
          {/* Mini stats */}
          <div className="hidden shrink-0 gap-4 sm:flex">
            <div className="text-center">
              <p className="text-lg font-extrabold text-remata-ink">{stats.subastasActivas}</p>
              <p className="text-[10px] text-remata-stone">Activas</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-extrabold text-remata-ink">{stats.subastasFinalizadas}</p>
              <p className="text-[10px] text-remata-stone">Vendidas</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-extrabold text-emerald-600">{formatPrecio(stats.ingresosTotales)}</p>
              <p className="text-[10px] text-remata-stone">Ingresos</p>
            </div>
          </div>
        </section>

        {/* Formulario de edición */}
        <section className="mt-4 rounded-2xl border border-black/[0.06] bg-white p-5 sm:p-6">
          <h2 className="text-sm font-bold text-remata-ink">Datos de la tienda</h2>
          <p className="mt-0.5 text-xs text-remata-stone">
            Estos datos se muestran en tu tienda pública y en tus subastas.
          </p>
          <div className="mt-5">
            <EditStoreForm
              currentSlug={profile.storeSlug!}
              currentName={profile.fullName}
            />
          </div>
        </section>

        {/* Info adicional */}
        <section className="mt-4 rounded-2xl border border-black/[0.06] bg-white p-5">
          <h2 className="text-sm font-bold text-remata-ink">Información de cuenta</h2>
          <dl className="mt-3 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <dt className="text-xs text-remata-stone">Tipo de cuenta</dt>
              <dd className="text-sm font-medium text-remata-ink">Vendedor</dd>
            </div>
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
          <p className="mt-1 text-xs text-red-600/80">
            Desactivar tu tienda oculta todos tus productos del feed y las búsquedas.
          </p>
          <button
            disabled
            className="mt-3 rounded-full border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-600 opacity-60"
            title="Disponible próximamente"
          >
            Desactivar tienda
          </button>
          <p className="mt-1 text-[10px] text-remata-stone">Próximamente</p>
        </section>
      </div>
    </main>
  );
}
