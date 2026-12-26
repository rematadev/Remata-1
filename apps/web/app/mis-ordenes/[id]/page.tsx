import { redirect, notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getOrdenDetalle, getOrdenPorSubasta, yaCalificoOrden } from '@/lib/subastas/queries';
import { Recepcion } from '@/components/recepcion/recepcion';
import { getCompraQr } from '@/lib/recepcion/queries';
import { pagosActivos } from '@/lib/pagos/queries';
import { PagoOrden } from '@/components/pagos/pago-orden';
import { finalizarSubastaSiVencio } from '@/lib/subastas/finalizar';
import { formatPrecio } from '@/lib/subastas/format';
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

  const fechaFinalizacion = new Date(orden.finalizadaEn).toLocaleDateString('es-BO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const estadoActual = orden.estado;
  const conQr = await pagosActivos();
  const idOrden = (await getOrdenPorSubasta(id))?.id;
  const ordenId = conQr ? idOrden : undefined;
  // Una compra ya pagada se confirma y reclama aunque después se apaguen los pagos.
  const compraQr = idOrden ? await getCompraQr(idOrden) : null;
  const yaCalificado = compraQr ? await yaCalificoOrden(id, currentUser.user.id) : false;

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
              : undefined}
          />
        </div>

        {compraQr && idOrden && (
          <div className="mt-6">
            <Recepcion
              ordenId={idOrden}
              usuarioId={currentUser.user.id}
              titulo={orden.producto.titulo}
              foto={orden.producto.fotos[0]}
              vendedor={orden.vendedor.nombreCompleto}
              calificarHref={yaCalificado ? undefined : `/ordenes/${id}#calificar`}
            />
          </div>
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

        {ordenId && (
          <div className="mt-6">
            <PagoOrden
              ordenId={ordenId}
              estado={estadoActual}
              usuarioId={currentUser.user.id}
              conRecepcion={compraQr !== null}
              compra={{ titulo: orden.producto.titulo, foto: orden.producto.fotos[0], vendedor: orden.vendedor.nombreCompleto, monto: orden.precioFinal }}
            />
          </div>
        )}

        {/* Timeline + Info lateral */}
        <div className="mt-6 grid gap-4 sm:grid-cols-5">
          {/* Timeline — ocupa 3 columnas */}
          {!compraQr && (
          <section className="rounded-2xl border border-black/[0.06] bg-white p-5 sm:col-span-3">
            <h2 className="text-sm font-bold text-remata-ink">
              Progreso de la orden
            </h2>
            <div className="mt-4">
              <Timeline estadoActual={estadoActual} />
            </div>
          </section>
          )}

          {/* Panel lateral — ocupa 2 columnas */}
          <div className="flex flex-col gap-4 sm:col-span-2">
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

            {/* Próximo paso */}
            {!compraQr && !(ordenId && estadoActual === 'pago_pendiente') && (
              <section className="rounded-2xl border border-remata-orange/20 bg-remata-peach/20 p-5">
                <h2 className="text-sm font-bold text-remata-ink">Siguiente paso</h2>
                <ProximoPaso estado={estadoActual} />
              </section>
            )}

            {/* Resumen de pago */}
            <section className="rounded-2xl border border-black/[0.06] bg-white p-5">
              <h2 className="text-sm font-bold text-remata-ink">Resumen</h2>
              <dl className="mt-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <dt className="text-xs text-remata-stone">Precio final</dt>
                  <dd className="text-sm font-bold text-remata-ink">
                    {formatPrecio(orden.precioFinal)}
                  </dd>
                </div>
                {!compraQr && (
                <div className="flex items-center justify-between">
                  <dt className="text-xs text-remata-stone">Delivery (Yango)</dt>
                  <dd className="text-sm font-medium text-remata-stone">
                    Por coordinar
                  </dd>
                </div>
                )}
                <div className="mt-1 border-t border-black/[0.04] pt-2">
                  <div className="flex items-center justify-between">
                    <dt className="text-xs font-semibold text-remata-ink">{compraQr ? 'Total pagado' : 'Total estimado'}</dt>
                    <dd className="text-lg font-extrabold text-remata-ink">
                      {formatPrecio(orden.precioFinal)}
                    </dd>
                  </div>
                  {!compraQr && (
                  <p className="mt-1 text-xs text-remata-stone">
                    + costo de delivery al coordinar
                  </p>
                  )}
                </div>
              </dl>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

// ─── Componentes internos ────────────────────────────────────────────────────

const PASOS_TIMELINE: { estado: EstadoOrden; label: string; descripcion: string }[] = [
  {
    estado: 'pendiente_coordinacion',
    label: 'Subasta ganada',
    descripcion: 'Ganaste la subasta. Coordiná la entrega con el vendedor.',
  },
  {
    estado: 'coordinando',
    label: 'Coordinando entrega',
    descripcion: 'Ambas partes eligen horario y lugar de entrega.',
  },
  {
    estado: 'pago_pendiente',
    label: 'Pago pendiente',
    descripcion: 'Escaneá el QR único de esta orden para pagar.',
  },
  {
    estado: 'pago_confirmado',
    label: 'Pago confirmado',
    descripcion: 'Pago recibido. El delivery se despacha pronto.',
  },
  {
    estado: 'en_camino',
    label: 'En camino',
    descripcion: 'Yango está llevando tu producto.',
  },
  {
    estado: 'entregado',
    label: 'Entregado',
    descripcion: 'El producto fue entregado. Verificá y calificá.',
  },
];

function Timeline({ estadoActual }: { estadoActual: EstadoOrden }) {
  const indiceActual = PASOS_TIMELINE.findIndex((p) => p.estado === estadoActual);

  return (
    <div className="flex flex-col gap-0">
      {PASOS_TIMELINE.map((paso, i) => {
        const completado = i < indiceActual;
        const activo = i === indiceActual;
        const futuro = i > indiceActual;

        return (
          <div key={paso.estado} className="flex gap-3">
            {/* Línea + círculo */}
            <div className="flex flex-col items-center">
              <div
                className={`
                  flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all
                  ${completado
                    ? 'bg-emerald-700 text-white'
                    : activo
                      ? 'bg-remata-orange text-white ring-4 ring-remata-orange/20'
                      : 'border-2 border-dashed border-remata-secondary bg-white text-remata-secondary'
                  }
                `}
              >
                {completado ? '✓' : i + 1}
              </div>
              {i < PASOS_TIMELINE.length - 1 && (
                <div
                  className={`
                    w-0.5 flex-1 min-h-6
                    ${completado ? 'bg-emerald-500' : 'border-l-2 border-dashed border-remata-secondary/50'}
                  `}
                />
              )}
            </div>

            {/* Contenido */}
            <div data-estado={completado ? 'completado' : activo ? 'activo' : 'pendiente'} className={`pb-5 ${futuro ? 'text-remata-secondary' : ''}`}>
              <p
                className={`
                  text-sm font-semibold
                  ${activo ? 'text-remata-orange' : completado ? 'text-remata-ink' : 'font-medium text-remata-secondary'}
                `}
              >
                {paso.label}
                <span className="sr-only">{completado ? ' (completado)' : activo ? ' (paso actual)' : ' (pendiente)'}</span>
              </p>
              <p className={`mt-0.5 text-xs ${futuro ? 'text-remata-secondary' : 'text-remata-stone'}`}>
                {paso.descripcion}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProximoPaso({ estado }: { estado: EstadoOrden }) {
  const acciones: Record<EstadoOrden, { texto: string; cta: string | null; ctaLabel: string }> = {
    pendiente_coordinacion: {
      texto: 'El vendedor y vos necesitan coordinar horario y lugar para la entrega.',
      cta: null,
      ctaLabel: 'Coordinar entrega',
    },
    coordinando: {
      texto: 'Elegí un horario disponible para recibir el producto.',
      cta: null,
      ctaLabel: 'Seleccionar horario',
    },
    pago_pendiente: {
      texto: 'Escaneá el código QR de esta orden para completar el pago.',
      cta: null,
      ctaLabel: 'Ver QR de pago',
    },
    pago_confirmado: {
      texto: 'Tu pago fue confirmado. El vendedor prepara el envío.',
      cta: null,
      ctaLabel: '',
    },
    en_camino: {
      texto: 'Tu producto está en camino con Yango. Esperalo en el lugar coordinado.',
      cta: null,
      ctaLabel: '',
    },
    entregado: {
      texto: 'Revisá el producto y dejá tu calificación al vendedor.',
      cta: null,
      ctaLabel: 'Calificar vendedor',
    },
    completada: {
      texto: 'Esta orden fue completada exitosamente.',
      cta: null,
      ctaLabel: '',
    },
    cancelada: {
      texto: 'Esta orden fue cancelada.',
      cta: null,
      ctaLabel: '',
    },
  };

  const accion = acciones[estado];

  return (
    <div className="mt-2">
      <p className="text-sm leading-relaxed text-remata-stone">
        {accion.texto}
      </p>
      {accion.ctaLabel && (
        <button
          disabled
          className="button-primary mt-3 w-full cursor-not-allowed text-xs opacity-60"
          title="Disponible próximamente"
        >
          {accion.ctaLabel}
        </button>
      )}
      {accion.ctaLabel && (
        <p className="mt-1 text-center text-xs text-remata-stone">
          Próximamente
        </p>
      )}
    </div>
  );
}

function EstadoBadgeLarge({ estado, etiqueta }: { estado: EstadoOrden; etiqueta?: string }) {
  const config: Record<string, { bg: string; text: string; label: string }> = {
    pendiente_coordinacion: { bg: 'bg-remata-surface-soft', text: 'text-remata-secondary', label: 'Pendiente de coordinación' },
    coordinando: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'Coordinando' },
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
