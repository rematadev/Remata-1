import { redirect } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getVendedorStats, getSubastasPorVendedor } from '@/lib/subastas/queries';
import { SubastaCard } from '@/components/subastas/subasta-card';
import { formatPrecio } from '@/lib/subastas/format';
import { EstadoBadge as EstadoFueraDeCurso } from '@/components/subastas/estado-badge';
import { estaEnJuego, pausadasAlFinal } from '@/lib/subastas/pausa';
import type { Route } from 'next';
import type { EstadoSubasta } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

export default async function VenderPage() {
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/vender');
  }

  if (!currentUser.user.profile) {
    redirect('/auth/completar-perfil?redirect=/vender');
  }

  const vendedorId = currentUser.user.id;
  const storeSlug = currentUser.user.profile.storeSlug;
  const nombreVendedor = currentUser.user.profile.fullName;

  const [stats, todasSubastas] = await Promise.all([
    getVendedorStats(vendedorId),
    getSubastasPorVendedor(vendedorId),
  ]);

  const vigentes          = pausadasAlFinal(todasSubastas.filter((s) => estaEnJuego(s.estado)));
  const subastasActivas   = vigentes.slice(0, 4);
  const subastasRecientes = todasSubastas.slice(0, 6);

  return (
    <main className="container-shell py-8 sm:py-10">
      <div className="mx-auto max-w-5xl">

        {/* Header */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="avatar-amber h-14 w-14 shrink-0 text-xl font-bold">
              {nombreVendedor.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="section-tag mb-1">Panel de vendedor</div>
              <h1 className="text-2xl font-bold text-remata-ink">
                Hola, {nombreVendedor.split(' ')[0]}
              </h1>
              {storeSlug ? (
                <Link href={`/tiendas/${storeSlug}` as Route} className="text-sm font-medium text-remata-orange hover:underline">
                  @{storeSlug}
                </Link>
              ) : (
                <p className="text-sm text-remata-stone">
                  Todavía no tenés tienda.{' '}
                  <Link href={'/tienda/editar' as Route} className="font-medium text-remata-orange hover:underline">
                    Crear mi tienda
                  </Link>
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <Link href={'/lives/estudio' as Route} className="button-primary px-6">
              Transmitir en vivo
            </Link>
            <Link href="/publicar" className="button-primary px-6">
              + Publicar subasta
            </Link>
          </div>
        </div>

        {/* Stats cards */}
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <StatCard label="Activas"        valor={stats.subastasActivas}    icono="🔴" acento={stats.subastasActivas > 0} />
          <StatCard label="Finalizadas"    valor={stats.subastasFinalizadas} icono="✅" />
          <StatCard label="Pujas recibidas"valor={stats.totalPujas}          icono="🔨" />
          <StatCard label="Ingresos"       valor={stats.ingresosTotales}     icono="💰" esPrecio />
        </div>

        {/* Acciones rápidas */}
        <section className="mt-6 rounded-2xl border border-remata-stone/10 bg-white p-5">
          <h2 className="text-base font-bold text-remata-ink">Acciones rápidas</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <QuickAction href="/publicar"              icono="📦" label="Publicar" />
            <QuickAction href="/mis-subastas"          icono="📋" label="Mis publicaciones" />
            {storeSlug ? (
              <QuickAction href={`/tiendas/${storeSlug}`} icono="🏪" label="Ver tienda" />
            ) : (
              <QuickAction href="/tienda/editar" icono="🏪" label="Crear tienda" />
            )}
            <QuickAction href="/perfil"                icono="👤" label="Mi perfil" />
          </div>
        </section>

        {/* Subastas activas */}
        {subastasActivas.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-remata-ink flex items-center gap-2">
                Subastas en vivo
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-remata-orange text-[10px] font-bold text-white">
                  {vigentes.length}
                </span>
              </h2>
              <Link href={'/mis-subastas?tab=activas' as Route} className="text-xs font-medium text-remata-orange hover:underline">
                Ver todas →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
              {subastasActivas.map((subasta) => (
                <SubastaCard key={subasta.id} subasta={subasta} />
              ))}
            </div>
          </section>
        )}

        {/* Actividad reciente */}
        {subastasRecientes.length > 0 ? (
          <section className="mt-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-remata-ink">Actividad reciente</h2>
              <Link href={'/mis-subastas' as Route} className="text-xs font-medium text-remata-orange hover:underline">
                Ver historial →
              </Link>
            </div>
            <div className="flex flex-col gap-2">
              {subastasRecientes.map((subasta) => (
                <Link
                  key={subasta.id}
                  href={`/subastas/${subasta.id}` as Route}
                  className="flex items-center gap-4 rounded-2xl border border-remata-stone/10 bg-white p-4 transition-all hover:border-remata-orange/20 hover:shadow-[var(--shadow-card)]"
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-remata-sand">
                    {subasta.producto.fotos[0] ? (
                      <Image src={subasta.producto.fotos[0]} alt={subasta.producto.titulo} fill sizes="48px" className="object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-lg text-remata-stone/30">📦</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-remata-ink">{subasta.producto.titulo}</p>
                    <p className="mt-0.5 text-xs text-remata-stone">
                      {subasta.totalPujas} {subasta.totalPujas === 1 ? 'puja' : 'pujas'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className="text-base font-bold text-remata-orange"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {formatPrecio(subasta.precioActual)}
                    </p>
                  </div>
                  <EstadoBadge estado={subasta.estado} />
                </Link>
              ))}
            </div>
          </section>
        ) : (
          <section className="mt-12 text-center">
            <p className="text-5xl">📦</p>
            <p className="mt-4 text-base font-bold text-remata-ink">Todavía no publicaste nada</p>
            <p className="mt-1 text-sm text-remata-stone">Publicá tu primer producto y empezá a vender en Remata.</p>
            <Link href="/publicar" className="button-primary mt-6 inline-flex">Publicar subasta</Link>
          </section>
        )}

      </div>
    </main>
  );
}

// ── Componentes internos ──────────────────────────────────────────────────────

function StatCard({ label, valor, icono, acento = false, esPrecio = false }: {
  label: string; valor: number; icono: string; acento?: boolean; esPrecio?: boolean;
}) {
  return (
    <div className={`rounded-2xl border p-4 transition-all ${
      acento ? 'border-remata-orange/20 bg-remata-peach/30' : 'border-remata-stone/10 bg-white'
    }`}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-lg">{icono}</span>
        <span className="text-xs font-medium text-remata-stone">{label}</span>
      </div>
      <p
        className="text-2xl font-bold text-remata-ink"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {esPrecio ? formatPrecio(valor) : valor.toLocaleString('es-BO')}
      </p>
    </div>
  );
}

function QuickAction({ href, icono, label }: { href: string; icono: string; label: string }) {
  return (
    <Link
      href={href as Route}
      className="flex flex-col items-center gap-2 rounded-xl border border-remata-stone/10 bg-remata-sand/20 p-3 text-center transition-all hover:border-remata-orange/25 hover:bg-remata-peach/20"
    >
      <span className="text-xl">{icono}</span>
      <span className="text-xs font-medium text-remata-ink">{label}</span>
    </Link>
  );
}

function EstadoBadge({ estado }: { estado: EstadoSubasta }) {
  if (estado === 'pausada' || estado === 'cancelada') return <EstadoFueraDeCurso estado={estado} />;

  const config: Record<string, { bg: string; text: string; label: string }> = {
    activa:     { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'En vivo' },
    finalizada: { bg: 'bg-remata-sand', text: 'text-remata-stone', label: 'Finalizada' },
    programada: { bg: 'bg-remata-peach',text: 'text-remata-orange',label: 'Programada' },
  };
  const { bg, text, label } = config[estado] ?? config.programada;
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium ${bg} ${text}`}>
      {label}
    </span>
  );
}
