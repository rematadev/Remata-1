import { redirect, notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import type { Route } from 'next';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getOrdenLive } from '@/lib/subastas/queries-ordenes-live';
import { getCoordinacionEntrega } from '@/lib/entrega/queries';
import { CoordinacionEntregaPanel } from '@/components/ordenes/coordinacion-entrega-panel';
import { MODALIDAD_ENTREGA_LABELS } from '@/lib/entrega/types';
import { Recepcion } from '@/components/recepcion/recepcion';
import { getCompraQr } from '@/lib/recepcion/queries';
import { formatPrecio, formatPrecioCentavos } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { EstadoOrden } from '@/lib/subastas/types';

export const dynamic = 'force-dynamic';

// La orden de un live nace pagada: ningún estado puede hablar de un pago pendiente.
const ESTADO_LABELS: Record<EstadoOrden, string> = {
  pendiente_coordinacion: 'Pendiente de coordinación',
  coordinando: 'Coordinando',
  pago_pendiente: 'Entrega coordinada',
  pago_confirmado: 'Entrega coordinada',
  en_camino: 'En camino',
  entregado: 'Entregado',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

export default async function OrdenLivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect(`/auth?redirect=/ordenes/live/${id}`);
  }

  const userId = currentUser.user.id;
  const orden = await getOrdenLive(id, userId);
  if (!orden) notFound();

  const esVendedor = orden.vendedor.id === userId;
  const contraparte = esVendedor ? orden.comprador : orden.vendedor;
  const [coordinacion, compraQr] = await Promise.all([getCoordinacionEntrega(orden.id), getCompraQr(orden.id)]);
  const { producto } = orden;
  const acordada = Boolean(coordinacion?.confirmadoCompradorEn && coordinacion.confirmadoVendedorEn);
  const coordinando = orden.estado === 'pendiente_coordinacion' || orden.estado === 'coordinando';
  const ocultarPaso = !esVendedor && compraQr !== null && (compraQr.fase !== 'camino' || acordada || !coordinando);
  const estadoLabel = compraQr?.fase === 'revision' ? 'Pago frenado'
    : compraQr?.fase === 'devolucion' ? (compraQr.devuelta ? 'Devuelta' : 'Devolución en camino')
    : ESTADO_LABELS[orden.estado];

  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-3xl">
        <Link href={(esVendedor ? '/mis-subastas' : '/mis-ordenes?tab=ganadas') as Route} className="inline-flex min-h-11 items-center text-xs text-remata-stone underline">
          {esVendedor ? 'Mis publicaciones' : 'Mis pujas'}
        </Link>

        <h1 className="break-words text-2xl font-extrabold text-remata-ink sm:text-3xl">{producto.titulo}</h1>
        <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">Pagada en un live</span>
          <span className="rounded-full bg-remata-sand px-3 py-1 text-remata-ink">{estadoLabel}</span>
        </div>

        {compraQr && !esVendedor && (
          <div className="mt-6">
            <Recepcion ordenId={orden.id} usuarioId={userId} titulo={producto.titulo} foto={producto.foto} vendedor={orden.vendedor.nombreCompleto} />
          </div>
        )}
        {compraQr && esVendedor && (
          <Link href={`/perfil/cobros#orden-${orden.id}` as Route} className="button-secondary mt-4 inline-flex text-sm">
            Ver mis cobros
          </Link>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-5">
          <div className="flex min-w-0 flex-col gap-4 sm:col-span-3">
            <section aria-label="Producto" className="flex gap-4 rounded-2xl border border-black/[0.06] bg-white p-4">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-remata-sand">
                {producto.foto ? (
                  <Image src={producto.foto} alt={producto.titulo} fill sizes="80px" className="object-cover" />
                ) : (
                  <div aria-hidden="true" className="flex h-full w-full items-center justify-center text-2xl">📦</div>
                )}
              </div>
              <div className="min-w-0 break-words">
                <p className="text-sm text-remata-stone">{producto.descripcion}</p>
                {producto.condicion && (
                  <p className="mt-2 text-xs font-medium text-remata-stone">{CONDICION_LABELS[producto.condicion]}</p>
                )}
              </div>
            </section>

            <CoordinacionEntregaPanel
              ordenId={orden.id}
              usuarioId={userId}
              esComprador={!esVendedor}
              estado={orden.estado}
              coordinacion={coordinacion}
              pagada
              conRecepcion={compraQr !== null}
              ocultarPaso={ocultarPaso}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-4 sm:col-span-2">
            <section className="rounded-2xl border border-black/[0.06] bg-white p-5">
              <h2 className="text-base font-bold text-remata-ink">{esVendedor ? 'Comprador' : 'Vendedor'}</h2>
              <p className="mt-2 break-words text-sm font-medium text-remata-ink">{contraparte.nombreCompleto}</p>
              {!esVendedor && orden.vendedor.tiendaSlug && (
                <Link href={`/tiendas/${orden.vendedor.tiendaSlug}` as Route} className="inline-flex min-h-11 items-center text-xs font-medium text-remata-ink underline">
                  @{orden.vendedor.tiendaSlug}
                </Link>
              )}
            </section>

            <section className="rounded-2xl border border-black/[0.06] bg-white p-5">
              <h2 className="text-base font-bold text-remata-ink">Resumen</h2>
              <dl className="mt-3 flex flex-col gap-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-remata-stone">Precio pagado</dt>
                  <dd className="font-bold text-remata-ink">{formatPrecio(orden.monto)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-remata-stone">Entrega</dt>
                  <dd className="text-right text-remata-ink">
                    {coordinacion ? MODALIDAD_ENTREGA_LABELS[coordinacion.modalidad] : 'Por coordinar'}
                  </dd>
                </div>
                {esVendedor && (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt className="text-remata-stone">Comisión Remata (7%)</dt>
                      <dd className="text-remata-ink">- {formatPrecioCentavos(orden.comision)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-t border-black/[0.06] pt-2">
                      <dt className="font-bold text-remata-ink">Te queda tras la comisión</dt>
                      <dd className="font-bold text-emerald-700">{formatPrecioCentavos(orden.monto - orden.comision)}</dd>
                    </div>
                  </>
                )}
              </dl>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
