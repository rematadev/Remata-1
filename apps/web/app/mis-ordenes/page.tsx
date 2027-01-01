import { redirect } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getSubastasGanadas, getSubastasDondePuje } from '@/lib/subastas/queries';
import { getOrdenesDeSubastas, getPagosDeOrdenes } from '@/lib/subastas/queries-plazos';
import { avisoPagar, plazoVencido, porPagar } from '@/lib/entrega/plazo';
import { SubastaCard } from '@/components/subastas/subasta-card';
import { formatPrecio } from '@/lib/subastas/format';
import { getOrdenesLive } from '@/lib/subastas/queries-ordenes-live';
import { getAvisosSinLeer, getCanceladasPorRemata } from '@/lib/subastas/avisos';
import { getDevoluciones } from '@/lib/pagos/queries';
import { Devoluciones } from '@/components/pagos/devoluciones';
import { ReservasPendientes } from '@/components/lives/reservas-pendientes';
import { AvisosPostor } from '@/components/ordenes/avisos-postor';
import { OrdenLiveFila } from '@/components/ordenes/orden-live-fila';
import { FeedRealtimeRefresher } from '@/components/subastas/feed-realtime-refresher';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'pujando', label: 'Pujando' },
  { key: 'ganadas', label: 'Ganadas' },
] as const;

type TabKey = typeof TABS[number]['key'];

type MisOrdenesPageProps = {
  searchParams: Promise<{ tab?: string; aviso?: string }>;
};

export default async function MisOrdenesPage({ searchParams }: MisOrdenesPageProps) {
  const params = await searchParams;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/mis-ordenes');
  }

  const userId = currentUser.user.id;

  const [pujando, ganadas, ordenesLive, avisos, devoluciones, canceladas] = await Promise.all([
    getSubastasDondePuje(userId),
    getSubastasGanadas(userId),
    getOrdenesLive(userId, 'comprador'),
    getAvisosSinLeer(userId),
    getDevoluciones(userId),
    getCanceladasPorRemata(userId),
  ]);

  const ordenes = await getOrdenesDeSubastas(ganadas.map((s) => s.id));
  const conPlazo = [...ordenes.values()].filter((o) => o.vencePagoEn && !o.sinPago && porPagar(o.estado));
  const pagos = await getPagosDeOrdenes(userId, conPlazo.map((o) => o.id));
  const ahora = Date.now();
  const estadoGanada = (subastaId: string) => {
    const orden = ordenes.get(subastaId);
    if (orden?.sinPago) return { texto: 'Cancelada: no se pagó a tiempo', clase: 'bg-red-100 text-red-700' };
    const pago = orden && pagos?.get(orden.id);
    // Sin saber si ya pagó, no se le pide que pague.
    if (!orden || !pagos || !conPlazo.includes(orden) || pago?.entro) return { texto: 'Ganada', clase: 'bg-emerald-100 text-emerald-700' };
    const plazo = orden.vencePagoEn!;
    const detalle = plazoVencido(plazo, ahora, pago?.qrVence) ? 'El plazo para pagar ya venció.'
      : plazoVencido(plazo, ahora) ? null : avisoPagar(plazo);
    return { texto: 'Falta pagar', clase: 'bg-amber-100 text-amber-800', detalle };
  };

  // Tab activo
  const tabActivo: TabKey = TABS.some((t) => t.key === params.tab)
    ? (params.tab as TabKey)
    : 'pujando';

  const subastasMostradas = tabActivo === 'pujando' ? pujando : ganadas;

  const contadores = {
    pujando: pujando.length + canceladas.length,
    ganadas: ganadas.length + (ordenesLive?.length ?? 0),
  };
  // Sin las compras en lives no sabemos cuántas ganadas hay.
  const sinLives = ordenesLive === null;
  const vacio = contadores[tabActivo] === 0 && !(sinLives && tabActivo === 'ganadas');

  return (
    <main className="container-shell py-6 sm:py-8">
      <FeedRealtimeRefresher />
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Mis pujas
          </h1>
          <p className="mt-1 text-sm text-remata-stone">
            Subastas donde participaste o ganaste, y tus compras en lives.
          </p>
        </div>

        {params.aviso === 'error' && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            No pudimos marcar el aviso. Intentá de nuevo.
          </p>
        )}
        <Devoluciones lista={devoluciones} />
        {await ReservasPendientes({ userId, rol: 'comprador' })}
        {/* Las que canceló Remata ya salen en la lista: no se repiten como aviso. */}
        <AvisosPostor avisos={avisos?.filter((a) => !canceladas.some((c) => c.subastaId === a.subastaId)) ?? null} tab={tabActivo} />

        {/* Tabs */}
        <div className="mt-6 flex gap-1 rounded-xl border border-black/[0.06] bg-remata-sand/30 p-1">
          {TABS.map((tab) => (
            <Link
              key={tab.key}
              href={`/mis-ordenes?tab=${tab.key}` as Route}
              className={`
                flex min-h-11 items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all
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
                {tab.key === 'ganadas' && sinLives ? '–' : contadores[tab.key]}
              </span>
            </Link>
          ))}
        </div>

        {/* Contenido */}
        {tabActivo === 'pujando' && subastasMostradas.length > 0 && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
            {subastasMostradas.map((subasta) => (
              <SubastaCard key={subasta.id} subasta={subasta} />
            ))}
          </div>
        )}

        {tabActivo === 'pujando' && canceladas.length > 0 && (
          <ul className="mt-6 flex flex-col gap-3">
            {canceladas.map((c) => (
              <li key={c.subastaId}>
                <Link
                  href={`/subastas/${c.subastaId}` as Route}
                  className="flex min-h-11 flex-col gap-1 rounded-2xl border border-black/[0.06] bg-white p-4"
                >
                  <span className="text-sm font-semibold text-remata-ink [overflow-wrap:anywhere]">{c.titulo}</span>
                  <span className="text-sm text-remata-accent">Remata canceló esta subasta</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {tabActivo === 'ganadas' && !vacio && (
          <div className="mt-6 flex flex-col gap-3">
            {sinLives && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                No pudimos cargar tus compras en lives. Volvé a cargar la página.
              </p>
            )}
            {ordenesLive?.map((orden) => (
              <OrdenLiveFila
                key={orden.id}
                orden={orden}
                contraparte={`Vendedor: ${orden.vendedor.tiendaSlug ? `@${orden.vendedor.tiendaSlug}` : orden.vendedor.nombreCompleto}`}
              />
            ))}
            {subastasMostradas.map((subasta) => {
              const estado = estadoGanada(subasta.id);
              return (
              <div
                key={subasta.id}
                className="flex flex-wrap items-center gap-4 rounded-2xl border border-black/[0.06] bg-white p-4 transition-all hover:border-remata-orange/20 hover:shadow-sm"
              >
                {/* Thumbnail */}
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-remata-sand">
                  {subasta.producto.fotos[0] ? (
                    <Image
                      src={subasta.producto.fotos[0]}
                      alt={subasta.producto.titulo}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-2xl text-remata-stone/30">
                      📦
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="min-w-0 flex-1 basis-40">
                  <Link
                    href={`/mis-ordenes/${subasta.id}` as Route}
                    className="flex min-h-11 items-center text-sm font-semibold text-remata-ink hover:text-remata-orange"
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">{subasta.producto.titulo}</span>
                  </Link>
                  <p className="mt-0.5 text-xs text-remata-stone">
                    Vendedor: {subasta.vendedor.tiendaSlug ? `@${subasta.vendedor.tiendaSlug}` : subasta.vendedor.nombreCompleto}
                  </p>
                </div>

                {/* Precio final */}
                <div className="shrink-0 text-right">
                  <p className="text-xs font-medium text-remata-stone">Precio final</p>
                  <p className="text-lg font-extrabold text-remata-ink">
                    {formatPrecio(subasta.precioActual)}
                  </p>
                </div>

                {/* Badge */}
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${estado.clase}`}>
                  {estado.texto}
                </span>
                {estado.detalle && <p className="basis-full text-sm text-remata-secondary">{estado.detalle}</p>}
              </div>
              );
            })}
          </div>
        )}

        {/* Estado vacío */}
        {vacio && (
          <div className="mt-12 text-center">
            <p className="text-4xl">
              {tabActivo === 'pujando' ? '🔨' : '🏆'}
            </p>
            <p className="mt-3 text-sm font-semibold text-remata-ink">
              {tabActivo === 'pujando'
                ? 'No estás pujando en ninguna subasta'
                : 'Todavía no ganaste ninguna subasta'
              }
            </p>
            <p className="mt-1 text-xs text-remata-stone">
              Explorá subastas y hacé tu primera oferta.
            </p>
            <Link href="/subastas" className="button-primary mt-5 inline-flex text-xs">
              Explorar subastas
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
