import type { Metadata } from 'next';
import { fechaBolivia } from '@/lib/fechas';
import { leerPerfilModerado } from '@/lib/perfil-moderado';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getTiendaPorSlug, getSubastasPorVendedor, getReputacion, estaVerificado } from '@/lib/subastas/queries';
import { FeedRealtimeRefresher } from '@/components/subastas/feed-realtime-refresher';
import { estaEnJuego, pausadasAlFinal } from '@/lib/subastas/pausa';
import { Estrella } from '@/components/reputacion/estrella';
import { SubastaCard } from '@/components/subastas/subasta-card';
import { BotonDenunciar } from '@/components/denuncias/denunciar';
import { VerificadoBadge } from '@/components/identidad/verificado-badge';
import { ReputacionBadge } from '@/components/reputacion/reputacion-badge';
import { CalificacionesList } from '@/components/reputacion/calificaciones-list';
import type { Route } from 'next';
import type { ReputacionResumen, TiendaPublica } from '@/lib/subastas/types';
import { formatBoliviaPhone, normalizeBoliviaPhone } from '@/lib/validations/auth/phone';

type TiendaPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export async function generateMetadata({ params }: TiendaPageProps): Promise<Metadata> {
  const { slug } = await params;
  const tienda = await getTiendaPorSlug(slug);
  if (!tienda) return { title: 'Tienda no encontrada | Remata' };
  const titulo = `@${tienda.slug} — ${tienda.vendedor.nombreCompleto} | Remata`;
  const descripcion = `Tienda de ${tienda.vendedor.nombreCompleto} en Remata. Subastas online en Santa Cruz.`;
  return {
    title: titulo,
    description: descripcion,
    openGraph: { title: titulo, description: descripcion, type: 'profile' },
    twitter: { card: 'summary', title: titulo, description: descripcion },
  };
}

const TABS = [
  { key: 'activas',    label: 'En vivo' },
  { key: 'finalizadas',label: 'Finalizadas' },
  { key: 'resenas',    label: 'Reseñas' },
] as const;

type TabKey = typeof TABS[number]['key'];

export default async function TiendaPage({ params, searchParams }: TiendaPageProps) {
  const { slug } = await params;
  const { tab } = await searchParams;

  const tienda = await getTiendaPorSlug(slug);
  if (!tienda) notFound();

  const [todasSubastas, reputacion, verificado, moderado] = await Promise.all([
    getSubastasPorVendedor(tienda.vendedor.id),
    getReputacion(tienda.vendedor.id),
    estaVerificado(tienda.vendedor.id),
    leerPerfilModerado(),
  ]);
  // Oculta solo la puede leer su dueño.
  const oculta = moderado?.tienda?.slug === tienda.slug;

  const tabActivo: TabKey = TABS.some((t) => t.key === tab) ? (tab as TabKey) : 'activas';

  const subastasFiltradas = tabActivo === 'activas'
    ? pausadasAlFinal(todasSubastas.filter((s) => estaEnJuego(s.estado)))
    : tabActivo === 'finalizadas'
      ? todasSubastas.filter((s) => s.estado === 'finalizada')
      : [];

  const contadores = {
    activas:     todasSubastas.filter((s) => estaEnJuego(s.estado)).length,
    finalizadas: todasSubastas.filter((s) => s.estado === 'finalizada').length,
    resenas:     reputacion.totalCalificaciones,
  };

  const miembro = fechaBolivia(tienda.creadaEn, {
    month: 'long', year: 'numeric',
  });

  return (
    <main className="container-shell py-8 sm:py-10">
      <FeedRealtimeRefresher />
      <div className="mx-auto max-w-5xl">

        {oculta && (
          <div role="status" className="mb-4 rounded-2xl bg-remata-surface-ice p-4 text-sm text-remata-ink">
            <p className="font-bold">Remata ocultó tu tienda</p>
            <p>Solo vos la ves.</p>
            <Link href="/tienda/editar" className="inline-flex min-h-11 items-center font-bold underline">Ver el motivo</Link>
          </div>
        )}

        {/* Header de tienda */}
        <div className="flex flex-col gap-5 rounded-2xl border border-remata-stone/10 bg-white p-6 shadow-[var(--shadow-card)] sm:flex-row sm:items-center">
          {/* Avatar */}
          <div className="avatar-amber h-20 w-20 shrink-0 text-3xl sm:h-24 sm:w-24 sm:text-4xl">
            {tienda.vendedor.nombreCompleto.charAt(0).toUpperCase()}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 max-w-full truncate text-2xl font-bold text-remata-ink sm:text-3xl">
                {tienda.vendedor.nombreCompleto}
              </h1>
              {verificado && <VerificadoBadge variante="completa" />}
            </div>
            <p className="mt-0.5 text-sm font-medium text-remata-orange">@{tienda.slug}</p>
            <p className="mt-1 text-xs text-remata-stone">
              Miembro desde {miembro} · {reputacion.totalVentas} {reputacion.totalVentas === 1 ? 'venta' : 'ventas'}
            </p>
            <ContactoVendedor vendedor={tienda.vendedor} />
            <div className="mt-3">
              <ReputacionBadge
                insignia={reputacion.insignia}
                esVerificado={reputacion.esVerificado}
                promedioCalificacion={reputacion.promedioCalificacion}
                totalCalificaciones={reputacion.totalCalificaciones}
                variante="completa"
              />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-6 flex gap-1 rounded-2xl border border-remata-stone/10 bg-remata-sand/30 p-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/tiendas/${slug}?tab=${t.key}` as Route}
              className={`
                flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 sm:gap-2 sm:px-4 text-xs font-medium transition-all
                ${tabActivo === t.key
                  ? 'bg-white text-remata-ink shadow-sm'
                  : 'text-remata-stone hover:text-remata-ink'
                }
              `}
            >
              {t.label}
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                tabActivo === t.key
                  ? 'bg-remata-orange text-white'
                  : 'bg-remata-sand text-remata-stone'
              }`}>
                {contadores[t.key]}
              </span>
            </Link>
          ))}
        </div>

        {/* Contenido del tab */}
        {tabActivo === 'resenas' ? (
          <div className="mt-6">
            <ResenasTab reputacion={reputacion} />
          </div>
        ) : subastasFiltradas.length > 0 ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
            {subastasFiltradas.map((subasta) => (
              <SubastaCard key={subasta.id} subasta={subasta} />
            ))}
          </div>
        ) : (
          <div className="mt-16 text-center">
            <p className="text-5xl">🏪</p>
            <p className="mt-4 text-base font-bold text-remata-ink">
              {tabActivo === 'activas' ? 'No hay subastas en vivo ahora' : 'Todavía no hay subastas finalizadas'}
            </p>
            <p className="mt-1 text-sm text-remata-stone">
              Volvé más tarde para ver las novedades de esta tienda.
            </p>
            <Link href="/subastas" className="button-secondary mt-6 inline-flex text-sm">
              Explorar subastas
            </Link>
          </div>
        )}

        <div className="mt-8 border-t border-remata-line pt-4">
          <BotonDenunciar tipo="cuenta" id={tienda.vendedor.id} duenoId={tienda.vendedor.id}
            titulo={tienda.vendedor.nombreCompleto} detalle={`@${tienda.slug}`} />
        </div>
      </div>
    </main>
  );
}

// ── Contacto del vendedor ────────────────────────────────────────────────────

/**
 * Location and, only when the seller chose to show it (S6), the phone with a
 * WhatsApp link. perfiles_publicos already returns telefono null otherwise.
 */
function ContactoVendedor({ vendedor }: { vendedor: TiendaPublica['vendedor'] }) {
  const ubicacion = [vendedor.zona, vendedor.ciudad].filter(Boolean).join(', ');
  const celular = vendedor.telefono ? normalizeBoliviaPhone(vendedor.telefono) : '';

  if (!ubicacion && !celular) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-remata-stone">
      {ubicacion && <span data-testid="ubicacion-vendedor">{ubicacion}</span>}
      {celular && (
        <>
          <span className="font-medium text-remata-ink">{`+591 ${formatBoliviaPhone(celular)}`}</span>
          <a
            href={`https://wa.me/591${celular}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
          >
            Escribir por WhatsApp
          </a>
        </>
      )}
    </div>
  );
}

// ── Tab Reseñas ──────────────────────────────────────────────────────────────

function ResenasTab({ reputacion }: { reputacion: ReputacionResumen }) {
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      {/* Panel resumen */}
      <div className="flex flex-col gap-4 sm:col-span-1">
        <div className="rounded-2xl border border-remata-stone/10 bg-white p-5">
          <h3 className="text-xs font-medium uppercase tracking-wider text-remata-stone">Resumen</h3>

          <div className="mt-4 text-center">
            <p className="text-5xl font-bold text-remata-ink" style={{ fontFamily: 'var(--font-display)' }}>
              {reputacion.promedioCalificacion ?? '—'}
            </p>
            <div className="mt-2 flex justify-center gap-0.5">
              {[1, 2, 3, 4, 5].map((i) => {
                const llena = reputacion.promedioCalificacion !== null && i <= Math.round(reputacion.promedioCalificacion);
                return (
                  <Estrella key={i} estado={llena ? 'llena' : 'vacia'} />
                );
              })}
            </div>
            <p className="mt-1 text-xs text-remata-stone">
              {reputacion.totalCalificaciones} {reputacion.totalCalificaciones === 1 ? 'reseña' : 'reseñas'}
            </p>
          </div>

          <dl className="mt-4 flex flex-col gap-2 border-t border-remata-stone/8 pt-4">
            <div className="flex items-center justify-between">
              <dt className="text-xs text-remata-stone">Ventas completadas</dt>
              <dd className="text-sm font-bold text-remata-ink">{reputacion.totalVentas}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-xs text-remata-stone">Compras realizadas</dt>
              <dd className="text-sm font-bold text-remata-ink">{reputacion.totalCompras}</dd>
            </div>
          </dl>
        </div>

        {/* Distribución */}
        {reputacion.totalCalificaciones > 0 && (
          <div className="rounded-2xl border border-remata-stone/10 bg-white p-5">
            <h3 className="text-xs font-medium uppercase tracking-wider text-remata-stone">Distribución</h3>
            <div className="mt-3 flex flex-col gap-2">
              {[5, 4, 3, 2, 1].map((estrella) => {
                const count = reputacion.calificacionesRecientes.filter((c) => c.puntaje === estrella).length;
                const porcentaje = reputacion.totalCalificaciones > 0
                  ? Math.round((count / reputacion.calificacionesRecientes.length) * 100)
                  : 0;
                return (
                  <div key={estrella} className="flex items-center gap-2">
                    <span className="w-3 text-right text-[10px] font-bold text-remata-stone">{estrella}</span>
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3 text-remata-accent">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
                    </svg>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-remata-sand/60">
                      <div className="h-full rounded-full bg-remata-accent transition-all" style={{ width: `${porcentaje}%` }} />
                    </div>
                    <span className="w-6 text-right text-xs text-remata-stone">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Reseñas */}
      <div className="sm:col-span-2">
        <div className="rounded-2xl border border-remata-stone/10 bg-white p-5">
          <h3 className="text-xs font-medium uppercase tracking-wider text-remata-stone">Reseñas recientes</h3>
          <div className="mt-4">
            <CalificacionesList calificaciones={reputacion.calificacionesRecientes} mostrarProducto />
          </div>
        </div>
      </div>
    </div>
  );
}
