import { redirect, notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getSubastaById, getOrdenPorSubasta, getReputacion, yaCalificoOrden } from '@/lib/subastas/queries';
import { EXPLICACION_PAUSA } from '@/lib/subastas/pausa';
import { finalizarSubastaSiVencio } from '@/lib/subastas/finalizar';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { EstadoOrden } from '@/lib/subastas/types';
import { CalificarForm } from '@/components/reputacion/calificar-form';
import { ReputacionBadge } from '@/components/reputacion/reputacion-badge';
import { CoordinacionEntregaPanel } from '@/components/ordenes/coordinacion-entrega-panel';
import { getCoordinacionEntrega } from '@/lib/entrega/queries';
import { Recepcion } from '@/components/recepcion/recepcion';
import { getCompraQr } from '@/lib/recepcion/queries';
import { derivarEstadosPasos } from '@/lib/entrega/pasos';
import { MODALIDAD_ENTREGA_LABELS } from '@/lib/entrega/types';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

type OrdenCoordinacionPageProps = {
  params: Promise<{ id: string }>;
};

export default async function OrdenCoordinacionPage({ params }: OrdenCoordinacionPageProps) {
  const { id } = await params;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect(`/auth?redirect=/ordenes/${id}`);
  }

  // Respaldo del cron: si la subasta venció, se cierra y se crea la orden antes de leer.
  await finalizarSubastaSiVencio(id);

  const subasta = await getSubastaById(id);
  if (!subasta) notFound();

  const userId = currentUser.user.id;
  const esVendedor = subasta.vendedor.id === userId;
  const esGanador  = subasta.ganadorId === userId;

  if (!esVendedor && !esGanador) {
    return (
      <main className="container-shell py-12">
        <div className="mx-auto max-w-md text-center">
          <p className="text-5xl">🔒</p>
          <h1 className="mt-5 text-3xl font-bold text-remata-ink">Sin acceso</h1>
          <p className="mt-2 text-sm text-remata-stone">
            Solo el vendedor y el ganador pueden ver la coordinación de esta orden.
          </p>
          <Link href="/subastas" className="button-secondary mt-6 inline-flex text-sm">
            Volver a subastas
          </Link>
        </div>
      </main>
    );
  }

  if (subasta.estado !== 'finalizada') {
    return (
      <main className="container-shell py-12">
        <div className="mx-auto max-w-md text-center">
          <p className="text-5xl">⏳</p>
          <h1 className="mt-5 text-3xl font-bold text-remata-ink">{subasta.estado === 'pausada' ? 'Subasta en pausa' : subasta.estado === 'cancelada' ? 'Subasta cancelada' : 'Subasta todavía activa'}</h1>
          <p className="mt-2 text-sm text-remata-stone">
            {subasta.estado === 'pausada'
              ? EXPLICACION_PAUSA
              : subasta.estado === 'cancelada'
                ? 'No se generó una orden para esta subasta.'
                : 'La coordinación se habilita cuando la subasta finaliza.'}
          </p>
          <Link href={`/subastas/${id}` as Route} className="button-primary mt-6 inline-flex text-sm">
            Ver subasta
          </Link>
        </div>
      </main>
    );
  }

  const orden = await getOrdenPorSubasta(id);

  if (!orden) {
    return (
      <main className="container-shell py-12">
        <div className="mx-auto max-w-md text-center">
          <p className="text-5xl">📭</p>
          <h1 className="mt-5 text-3xl font-bold text-remata-ink">Sin orden</h1>
          <p className="mt-2 text-sm text-remata-stone">
            Esta subasta terminó sin ganador, así que no se generó una orden.
          </p>
          <Link href={`/subastas/${id}` as Route} className="button-secondary mt-6 inline-flex text-sm">
            Ver subasta
          </Link>
        </div>
      </main>
    );
  }

  const estadoOrden: EstadoOrden = orden.estado;

  const [reputacionVendedor, yaCalificado, coordinacion, compraQr] = await Promise.all([
    !esVendedor ? getReputacion(subasta.vendedor.id) : Promise.resolve(null),
    esGanador ? yaCalificoOrden(id, userId) : Promise.resolve(false),
    getCoordinacionEntrega(orden.id),
    orden.id ? getCompraQr(orden.id) : null,
  ]);

  const recibeConQr = esGanador && compraQr !== null;
  const cerrada = estadoOrden === 'completada' || estadoOrden === 'cancelada';
  const puedeCalificar = esGanador && !yaCalificado && (!recibeConQr || cerrada);
  const estadoLabel = compraQr?.fase === 'revision' ? 'Pago frenado'
    : compraQr?.fase === 'devolucion' ? (compraQr.devuelta ? 'Devuelta' : 'Devolución en camino')
    : ESTADO_ORDEN_LABELS[estadoOrden];
  const pasos = derivarEstadosPasos(estadoOrden, coordinacion, yaCalificado);

  return (
    <main className="container-shell py-8 sm:py-10">
      <div className="mx-auto max-w-3xl">

        {/* Breadcrumb */}
        <nav className="mb-5 flex items-center gap-2 text-xs text-remata-stone">
          <Link href={esVendedor ? '/mis-subastas' : '/mis-ordenes'} className="hover:text-remata-orange transition-colors">
            {esVendedor ? 'Mis publicaciones' : 'Mis pujas'}
          </Link>
          <span>›</span>
          <span className="font-medium text-remata-ink">Coordinación</span>
        </nav>

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="section-tag mb-2">
              {esVendedor ? 'Vendés' : 'Comprás'}
            </div>
            <h1 className="text-2xl font-bold text-remata-ink sm:text-3xl">
              {subasta.producto.titulo}
            </h1>
            <span className="mt-2 inline-flex rounded-full bg-remata-peach px-3 py-1 text-xs font-medium text-remata-orange border border-remata-orange/20">
              {estadoLabel}
            </span>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[10px] font-medium uppercase tracking-wider text-remata-stone">Precio final</p>
            <p
              className="text-3xl font-bold text-remata-orange"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {formatPrecioCentavos(orden.monto)}
            </p>
          </div>
        </div>

        {recibeConQr && orden.id && (
          <div className="mt-6">
            <Recepcion
              ordenId={orden.id}
              usuarioId={userId}
              titulo={subasta.producto.titulo}
              foto={subasta.producto.fotos[0]}
              vendedor={subasta.vendedor.nombreCompleto}
              calificarHref={yaCalificado ? undefined : `/ordenes/${id}#calificar`}
            />
          </div>
        )}
        {esVendedor && compraQr && (
          <Link href={`/perfil/cobros#orden-${orden.id}` as Route} className="button-secondary mt-4 inline-flex text-sm">
            Ver mis cobros
          </Link>
        )}

        {/* Contenido principal */}
        <div className="mt-6 grid gap-4 sm:grid-cols-5">

          {/* Columna principal — 3 cols */}
          <div className="flex flex-col gap-4 sm:col-span-3">

            {/* Producto */}
            <section className="overflow-hidden rounded-2xl border border-remata-stone/10 bg-white">
              <div className="flex gap-4 p-4">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-remata-sand">
                  {subasta.producto.fotos[0] ? (
                    <Image src={subasta.producto.fotos[0]} alt={subasta.producto.titulo} fill sizes="80px" className="object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-2xl text-remata-stone/30">📦</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-remata-ink">{subasta.producto.titulo}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-remata-stone">{subasta.producto.descripcion}</p>
                  <span className="mt-2 inline-flex rounded-full bg-remata-sand px-2.5 py-0.5 text-[10px] font-medium text-remata-stone">
                    {CONDICION_LABELS[subasta.producto.condicion]}
                  </span>
                </div>
              </div>
            </section>

            {/* Pasos de coordinación */}
            {!recibeConQr && (
            <section className="rounded-2xl border border-remata-stone/10 bg-white p-5">
              <h2 className="text-base font-bold text-remata-ink">Pasos de la coordinación</h2>
              <div className="mt-4 flex flex-col gap-0">
                <CoordinacionPaso numero={1} titulo={esGanador ? 'Proponé cuándo recibirlo' : 'El comprador propone la entrega'} descripcion={esGanador ? 'Elegí una fecha y hora para la entrega.' : 'El comprador propone fecha y hora; vos podés confirmarla o proponer otra.'} estado={pasos.propuesta} />
                <CoordinacionPaso numero={2} titulo={esGanador ? 'Elegí delivery o pickup' : 'El comprador elige cómo recibir'} descripcion={coordinacion ? `${MODALIDAD_ENTREGA_LABELS[coordinacion.modalidad]}${coordinacion.direccion ? ` — ${coordinacion.direccion}` : ''}` : esGanador ? 'Podés elegir delivery a domicilio o pasar a buscar al vendedor.' : 'El comprador decide si quiere delivery o pickup.'} estado={pasos.modalidad} />
                <CoordinacionPaso numero={3} titulo="Confirmar horario" descripcion="Ambas partes confirman el horario coordinado." estado={pasos.confirmacion} />
                <CoordinacionPaso numero={4} titulo={esGanador ? 'Pagá con QR' : 'El comprador paga'} descripcion={esGanador ? 'Escaneá el QR único de esta orden. También podés elegir pago contra entrega.' : 'El comprador paga por QR o elige pago contra entrega.'} estado={pasos.pago} />
                <CoordinacionPaso numero={5} titulo="Entrega con Yango" descripcion="Yango recoge el producto y lo entrega con foto obligatoria." estado={pasos.entrega} />
                <CoordinacionPaso numero={6} titulo={esGanador ? 'Calificá al vendedor' : 'El comprador te califica'} descripcion={esGanador ? 'Contá tu experiencia para ayudar a otros compradores.' : 'El comprador califica tu atención y el producto.'} estado={pasos.calificacion} esUltimo />
              </div>
            </section>
            )}

            {puedeCalificar && (
              <div id="calificar" className="scroll-mt-20">
                <CalificarForm ordenId={id} destinatarioId={subasta.vendedor.id} destinatarioNombre={subasta.vendedor.nombreCompleto} productoTitulo={subasta.producto.titulo} />
              </div>
            )}

            {yaCalificado && esGanador && (
              <div className="rounded-2xl border border-emerald-200/60 bg-emerald-50/50 p-5 text-center">
                <p className="text-3xl">✅</p>
                <p className="mt-2 text-sm font-bold text-emerald-800">Ya calificaste esta orden</p>
                <p className="mt-1 text-xs text-emerald-600">Gracias por tu feedback. Tu reseña ayuda a otros compradores.</p>
              </div>
            )}

            {/* Reglas */}
            {!recibeConQr && (
            <section className="rounded-2xl border border-remata-orange/15 bg-remata-peach/30 p-5">
              <h2 className="text-sm font-bold text-remata-ink">Reglas de la coordinación</h2>
              <ul className="mt-3 flex flex-col gap-2 text-xs text-remata-stone">
                {[
                  { icon: '⏱️', text: esVendedor ? 'Tenés 12 horas para responder. Si no respondés, recibís penalización de reputación.' : 'Tenés 12 horas para responder. Si no respondés, perdés la reserva del producto.' },
                  { icon: '📅', text: 'La entrega debe completarse dentro de las 72 horas desde la coordinación.' },
                  { icon: '💰', text: 'El precio de subasta es VINCULANTE — no se renegocia después.' },
                  { icon: '📸', text: 'La foto de entrega es OBLIGATORIA para liberar los fondos al vendedor.' },
                ].map(({ icon, text }) => (
                  <li key={text} className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0">{icon}</span>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </section>
            )}

          </div>

          {/* Panel lateral — 2 cols */}
          <div className="flex flex-col gap-4 sm:col-span-2">

            {/* Contraparte */}
            <section className="rounded-2xl border border-remata-stone/10 bg-white p-5">
              <h2 className="text-base font-bold text-remata-ink">{esVendedor ? 'Comprador' : 'Vendedor'}</h2>
              <div className="mt-3 flex items-center gap-3">
                <div className="avatar-amber h-10 w-10 shrink-0 text-sm">
                  {esVendedor ? '?' : subasta.vendedor.nombreCompleto.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  {esVendedor ? (
                    <>
                      <p className="text-sm font-medium text-remata-ink">Ganador de la subasta</p>
                      <p className="text-xs text-remata-stone">Los datos se muestran al coordinar</p>
                    </>
                  ) : (
                    <>
                      <p className="truncate text-sm font-medium text-remata-ink">{subasta.vendedor.nombreCompleto}</p>
                      {subasta.vendedor.tiendaSlug && (
                        <Link href={`/tiendas/${subasta.vendedor.tiendaSlug}` as Route} className="text-xs font-medium text-remata-orange hover:underline">
                          @{subasta.vendedor.tiendaSlug}
                        </Link>
                      )}
                      {reputacionVendedor && (
                        <div className="mt-2">
                          <ReputacionBadge insignia={reputacionVendedor.insignia} esVerificado={reputacionVendedor.esVerificado} promedioCalificacion={reputacionVendedor.promedioCalificacion} totalCalificaciones={reputacionVendedor.totalCalificaciones} variante="compacta" />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Siguiente paso: coordinación de entrega */}
            <CoordinacionEntregaPanel
              ordenId={orden.id}
              subastaId={id}
              usuarioId={userId}
              esComprador={esGanador}
              estado={estadoOrden}
              coordinacion={coordinacion}
              pagada={compraQr !== null}
              conRecepcion={recibeConQr}
              ocultarPaso={recibeConQr}
            />

            {/* Resumen */}
            <section className="rounded-2xl border border-remata-stone/10 bg-white p-5">
              <h2 className="text-base font-bold text-remata-ink">Resumen</h2>
              <dl className="mt-3 flex flex-col divide-y divide-remata-stone/8">
                <div className="flex items-center justify-between py-2">
                  <dt className="text-xs text-remata-stone">Precio final</dt>
                  <dd className="text-sm font-bold text-remata-ink">{formatPrecioCentavos(orden.monto)}</dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-xs text-remata-stone">Comisión Remata (7%)</dt>
                  <dd className="text-sm font-medium text-remata-stone">
                    {esVendedor ? `- ${formatPrecioCentavos(orden.comision)}` : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-xs text-remata-stone">Entrega</dt>
                  <dd className="text-sm font-medium text-remata-stone">
                    {coordinacion ? MODALIDAD_ENTREGA_LABELS[coordinacion.modalidad] : 'Por coordinar'}
                  </dd>
                </div>
                {esVendedor && (
                  <div className="flex items-center justify-between pt-3">
                    <dt className="text-xs font-bold text-remata-ink">Vas a recibir</dt>
                    <dd
                      className="text-xl font-bold text-emerald-600"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {formatPrecioCentavos(orden.monto - orden.comision)}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            <Link href={`/subastas/${id}` as Route} className="button-secondary w-full justify-center text-sm">
              Ver subasta original
            </Link>

          </div>
        </div>
      </div>
    </main>
  );
}

const ESTADO_ORDEN_LABELS: Record<EstadoOrden, string> = {
  pendiente_coordinacion: 'Pendiente de coordinación',
  coordinando: 'Coordinando',
  pago_pendiente: 'Pago pendiente',
  pago_confirmado: 'Pago confirmado',
  en_camino: 'En camino',
  entregado: 'Entregado',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

// ── Componente interno ────────────────────────────────────────────────────────

function CoordinacionPaso({ numero, titulo, descripcion, estado, esUltimo = false }: {
  numero: number; titulo: string; descripcion: string;
  estado: 'completado' | 'activo' | 'futuro'; esUltimo?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all ${
          estado === 'completado' ? 'bg-emerald-500 text-white'
          : estado === 'activo'  ? 'bg-remata-orange text-white ring-4 ring-remata-orange/20'
          : 'border-2 border-remata-sand bg-white text-remata-stone'
        }`}>
          {estado === 'completado' ? '✓' : numero}
        </div>
        {!esUltimo && (
          <div className={`w-0.5 min-h-6 flex-1 ${estado === 'completado' ? 'bg-emerald-500' : 'bg-remata-sand'}`} />
        )}
      </div>
      <div className={`pb-5 ${estado === 'futuro' ? 'opacity-40' : ''}`}>
        <p className={`text-sm font-medium ${
          estado === 'activo' ? 'text-remata-orange' : estado === 'completado' ? 'text-remata-ink' : 'text-remata-stone'
        }`}>
          {titulo}
        </p>
        <p className="mt-0.5 text-xs text-remata-stone">{descripcion}</p>
      </div>
    </div>
  );
}
