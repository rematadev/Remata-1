import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getSubastasPorVendedor } from '@/lib/subastas/queries';
import { SubastaCard } from '@/components/subastas/subasta-card';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'activas', label: 'Activas', filtro: 'activa' },
  { key: 'finalizadas', label: 'Finalizadas', filtro: 'finalizada' },
  { key: 'todas', label: 'Todas', filtro: null },
] as const;

type TabKey = typeof TABS[number]['key'];

type MisSubastasPageProps = {
  searchParams: Promise<{ tab?: string }>;
};

export default async function MisSubastasPage({ searchParams }: MisSubastasPageProps) {
  const params = await searchParams;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/mis-subastas');
  }

  if (!currentUser.user.profile?.isSeller) {
    return (
      <main className="container-shell py-8">
        <div className="mx-auto max-w-md text-center">
          <h1 className="text-2xl font-extrabold text-remata-ink">
            Solo para vendedores
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Necesitás una tienda para ver tus subastas.
          </p>
          <Link
            href={'/auth/completar-perfil?redirect=/mis-subastas' as Route}
            className="button-primary mt-6 inline-flex"
          >
            Crear mi tienda
          </Link>
        </div>
      </main>
    );
  }

  const todasLasSubastas = await getSubastasPorVendedor(currentUser.user.id);

  // Tab activo
  const tabActivo: TabKey = TABS.some((t) => t.key === params.tab)
    ? (params.tab as TabKey)
    : 'activas';

  const tabConfig = TABS.find((t) => t.key === tabActivo)!;

  // Filtrar por estado
  const subastasFiltradas = tabConfig.filtro
    ? todasLasSubastas.filter((s) => s.estado === tabConfig.filtro)
    : todasLasSubastas;

  // Contadores para badges
  const contadores: Record<TabKey, number> = {
    activas: todasLasSubastas.filter((s) => s.estado === 'activa').length,
    finalizadas: todasLasSubastas.filter((s) => s.estado === 'finalizada').length,
    todas: todasLasSubastas.length,
  };

  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
              Mis subastas
            </h1>
            <p className="mt-1 text-sm text-remata-stone">
              Gestioná todas las subastas de tu tienda.
            </p>
          </div>
          <Link href="/publicar" className="button-primary shrink-0 px-5">
            + Nueva subasta
          </Link>
        </div>

        {/* Tabs */}
        <div className="mt-6 flex gap-1 rounded-xl border border-black/[0.06] bg-remata-sand/30 p-1">
          {TABS.map((tab) => (
            <Link
              key={tab.key}
              href={`/mis-subastas?tab=${tab.key}` as Route}
              className={`
                flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all
                ${tabActivo === tab.key
                  ? 'bg-white text-remata-ink shadow-sm'
                  : 'text-remata-stone hover:text-remata-ink'
                }
              `}
            >
              {tab.label}
              <span
                className={`
                  rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums
                  ${tabActivo === tab.key
                    ? 'bg-remata-orange text-white'
                    : 'bg-remata-sand text-remata-stone'
                  }
                `}
              >
                {contadores[tab.key]}
              </span>
            </Link>
          ))}
        </div>

        {/* Grid de subastas */}
        {subastasFiltradas.length > 0 ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
            {subastasFiltradas.map((subasta) => (
              <SubastaCard key={subasta.id} subasta={subasta} />
            ))}
          </div>
        ) : (
          <div className="mt-12 text-center">
            <p className="text-4xl">📦</p>
            <p className="mt-3 text-sm font-semibold text-remata-ink">
              {tabActivo === 'activas'
                ? 'No tenés subastas activas'
                : tabActivo === 'finalizadas'
                  ? 'No tenés subastas finalizadas'
                  : 'Todavía no publicaste nada'
              }
            </p>
            <p className="mt-1 text-xs text-remata-stone">
              Publicá tu primer producto y empezá a vender.
            </p>
            <Link href="/publicar" className="button-primary mt-5 inline-flex text-xs">
              Publicar subasta
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
