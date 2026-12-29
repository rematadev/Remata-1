import { redirect, notFound } from 'next/navigation';
import { fechaBolivia } from '@/lib/fechas';
import Image from 'next/image';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getOrdenDetalle, getOrdenPorSubasta } from '@/lib/subastas/queries';
import { getOrdenesDeSubastas } from '@/lib/subastas/queries-plazos';
import { avisoPagar, plazoVencido } from '@/lib/entrega/plazo';
import { getCompraQr } from '@/lib/recepcion/queries';
import { principal } from '@/components/cobros/comun';
import { pagosActivos } from '@/lib/pagos/queries';
import { PagoOrden } from '@/components/pagos/pago-orden';
import { finalizarSubastaSiVencio } from '@/lib/subastas/finalizar';
import { formatPrecio, formatPrecioCentavos } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { EstadoOrden } from '@/lib/subastas/types';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

type OrdenDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function OrdenDetailPage({ params }: OrdenDetailPageProps) {
  const { id } = await params;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect(`/auth?redirect=/mis-ordenes/${id}`);
  }

  // Respaldo del cron: si la subasta venció, se crea la orden antes de leerla.
  await finalizarSubastaSiVencio(id);

  const orden = await getOrdenDetalle(id, currentUser.user.id);

  if (!orden) {
    notFound();
  }

  const fechaFinalizacion = fechaBolivia(orden.finalizadaEn, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const estadoActual = orden.estado;
  const conQr = await pagosActivos();
  const porCoordinar = ['pendiente_coordinacion', 'coordinando', 'pago_pendiente'].includes(estadoActual);
  const idOrden = (await getOrdenPorSubasta(id))?.id;
  const ordenId = conQr ? idOrden : undefined;
  // Una compra ya pagada se confirma y reclama aunque después se apaguen los pagos.
  const compraQr = idOrden ? await getCompraQr(idOrden) : null;

  const plazo = (await getOrdenesDeSubastas([id])).get(id);
  // Pago que entró cuando la compra ya estaba cancelada.
  const tardio = estadoActual === 'cancelada' && compraQr?.fase === 'devolucion' && !compraQr.resolucion ? compraQr : null;
  const cancelada = Boolean(plazo?.sinPago) || tardio !== null;
  const vence = conQr && !compraQr && porCoordinar && plazo?.vencePagoEn && !plazoVencido(plazo.vencePagoEn, Date.now())
    ? plazo.vencePagoEn : null;

  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-3xl">
        {/* Breadcrumb */}
        <nav className="mb-4 flex items-center gap-2 text-xs text-remata-stone">
          <Link href="/mis-ordenes" className="hover:text-remata-orange">
            Mis pujas
          </Link>
          <span>&rsaquo;</span>
          <span className="text-remata-ink font-medium">Orden</span>
        </nav>

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
              {orden.producto.titulo}
            </h1>
            <p className="mt-1 text-sm text-remata-stone">
              Finalizada el {fechaFinalizacion}
            </p>
          </div>
          <EstadoBadgeLarge
            estado={estadoActual}
            etiqueta={compraQr?.fase === 'revision' ? 'Pago frenado'
              : compraQr?.fase === 'devolucion' ? (compraQr.devuelta ? 'Devuelta' : 'Devolución en camino')
              : porCoordinar ? (conQr && !compraQr ? 'Pago pendiente' : compraQr ? 'Falta coordinar la entrega' : 'Coordinen la entrega')
              : undefined}
          />
        </div>

        {vence && <p className="mt-6 rounded-2xl border border-remata-line bg-white p-4 text-sm font-semibold">{avisoPagar(vence)}</p>}

        {ordenId && (
          <div className="mt-6 empty:hidden">
            <PagoOrden
              ordenId={ordenId}
              estado={estadoActual}
              usuarioId={currentUser.user.id}
              conRecepcion={compraQr !== null}
              compra={{ titulo: orden.producto.titulo, foto: orden.producto.fotos[0], vendedor: orden.vendedor.nombreCompleto, monto: orden.precioFinal }}
            />
          </div>
        )}

        {cancelada && (
          <section className="mt-6 flex flex-col gap-2 rounded-2xl border border-remata-line bg-white p-4">
            <h2 className="text-base font-bold text-remata-ink">Se canceló la compra</h2>
            {plazo?.sinPago && <p className="text-sm text-remata-secondary">No se pagó en 24 horas.</p>}
            {tardio && (
              <p className="text-sm text-remata-secondary">
                La compra se canceló y {tardio.devuelta ? 'ya te devolvimos' : 'te devolvemos'} los {formatPrecioCentavos(tardio.pago.monto, tardio.pago.moneda)} completos.
              </p>
            )}
          </section>
        )}

        {idOrden && !cancelada && (
          <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-remata-line bg-white p-4">
            <h2 className="text-base font-bold text-remata-ink">{compraQr ? 'Tu compra está pagada' : 'La entrega'}</h2>
            <p className="text-sm text-remata-secondary">{conQr && !compraQr ? 'Después de pagar elegís cómo recibirlo.' : 'Elegí cómo recibirlo y seguí tu entrega.'}</p>
            {/* Sin pagar, esa pantalla solo devuelve acá. */}
            {(!conQr || compraQr) && <Link href={`/ordenes/${id}` as Route} className={principal}>Ver mi entrega</Link>}
          </section>
        )}

        {/* Producto card */}
        <section className="mt-6 overflow-hidden rounded-2xl border border-black/[0.06] bg-white">
          <div className="flex flex-col sm:flex-row">
            {/* Foto principal */}
            <div className="relative aspect-square w-full shrink-0 bg-remata-sand sm:w-56">
              {orden.producto.fotos[0] ? (
                <Image
                  src={orden.producto.fotos[0]}
                  alt={orden.producto.titulo}
                  fill
                  sizes="(max-width: 640px) 100vw, 224px"
                  className="object-cover"
                  priority
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-4xl text-remata-stone/30">
                  📦
                </div>
              )}
            </div>

            {/* Info del producto */}
            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <h2 className="text-lg font-bold text-remata-ink">
                  {orden.producto.titulo}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-remata-stone">
                  {orden.producto.descripcion}
                </p>
                <span className="mt-3 inline-flex rounded-md bg-remata-sand/80 px-2 py-0.5 text-xs font-medium text-remata-stone">
                  {CONDICION_LABELS[orden.producto.condicion]}
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between border-t border-black/[0.04] pt-4">
                <div>
                  <p className="text-xs font-medium text-remata-stone">
                    Precio final
                  </p>
                  <p className="text-2xl font-extrabold tracking-tight text-remata-ink">
                    {formatPrecio(orden.precioFinal)}
                  </p>
                </div>
                <Link
                  href={`/subastas/${orden.subastaId}` as Route}
                  className="text-xs font-semibold text-remata-orange hover:underline"
                >
                  Ver subasta &rarr;
                </Link>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {/* Vendedor */}
            <section className="rounded-2xl border border-black/[0.06] bg-white p-5">
              <h2 className="text-sm font-bold text-remata-ink">Vendedor</h2>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-remata-orange/10 text-sm font-extrabold text-remata-orange">
                  {orden.vendedor.nombreCompleto.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-remata-ink">
                    {orden.vendedor.nombreCompleto}
                  </p>
                  {orden.vendedor.tiendaSlug && (
                    <Link
                      href={`/tiendas/${orden.vendedor.tiendaSlug}` as Route}
                      className="text-xs font-medium text-remata-orange hover:underline"
                    >
                      @{orden.vendedor.tiendaSlug}
                    </Link>
                  )}
                </div>
              </div>
            </section>

            {/* Resumen de pago */}
            <section className="rounded-2xl border border-black/[0.06] bg-white p-5">
              <h2 className="text-sm font-bold text-remata-ink">Resumen</h2>
              <dl className="mt-3 flex items-center justify-between">
                <dt className="text-xs font-semibold text-remata-ink">{compraQr && !cancelada ? 'Total pagado' : 'Precio final'}</dt>
                <dd className="text-lg font-extrabold text-remata-ink">{formatPrecio(orden.precioFinal)}</dd>
              </dl>
            </section>
        </div>
      </div>
    </main>
  );
}

function EstadoBadgeLarge({ estado, etiqueta }: { estado: EstadoOrden; etiqueta?: string }) {
  const config: Record<string, { bg: string; text: string; label: string }> = {
    pendiente_coordinacion: { bg: 'bg-remata-surface-soft', text: 'text-remata-secondary', label: 'Falta coordinar la entrega' },
        coordinando: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'Falta coordinar la entrega' },
    pago_pendiente: { bg: 'bg-remata-surface-ice', text: 'text-remata-accent', label: 'Pago pendiente' },
    pago_confirmado: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Pago confirmado' },
    en_camino: { bg: 'bg-purple-100', text: 'text-purple-700', label: 'En camino' },
    entregado: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Entregado' },
    completada: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Completada' },
    cancelada: { bg: 'bg-red-100', text: 'text-red-700', label: 'Cancelada' },
  };

  const { bg, text, label } = config[estado] ?? config.pendiente_coordinacion;

  return (
    <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${bg} ${text}`}>
      {etiqueta ?? label}
    </span>
  );
}
