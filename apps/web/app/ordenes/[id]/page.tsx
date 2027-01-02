import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getSubastaById, getOrdenPorSubasta, yaCalificoOrden } from '@/lib/subastas/queries';
import { EXPLICACION_PAUSA } from '@/lib/subastas/pausa';
import { finalizarSubastaSiVencio } from '@/lib/subastas/finalizar';
import { CalificarForm } from '@/components/reputacion/calificar-form';
import { Motivo } from '@/components/avisos-remata/motivo';
import { leerCalificacionOculta } from '@/lib/perfil-moderado';
import { EntregaComprador } from '@/components/envios/entrega-comprador';
import { EntregaVendedor } from '@/components/envios/entrega-vendedor';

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
            Solo el vendedor y el ganador pueden ver la entrega de esta orden.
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
                : 'La entrega se habilita cuando la subasta finaliza.'}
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

  if (esVendedor) {
    return (
      <EntregaVendedor
        ordenId={orden.id ?? id}
        usuarioId={userId}
        titulo={subasta.producto.titulo}
        foto={subasta.producto.fotos[0]}
      />
    );
  }

  const yaCalificado = await yaCalificoOrden(id, userId);
  const oculta = yaCalificado ? await leerCalificacionOculta(id) : null;

  return (
    <EntregaComprador
      ordenId={orden.id ?? id}
      usuarioId={userId}
      subastaId={id}
      titulo={subasta.producto.titulo}
      foto={subasta.producto.fotos[0]}
      vendedor={subasta.vendedor.nombreCompleto}
      calificar={oculta ? (
        <div role="status" className="grid gap-2 rounded-2xl bg-remata-surface-ice p-4 text-sm text-remata-ink">
          <p>Tu calificación · {subasta.producto.titulo} · {oculta.puntaje} de 5</p>
          <p className="font-bold">Remata ocultó tu {oculta.alcance === 'toda' ? 'calificación' : 'comentario'}</p>
          <Motivo titulo="Motivo" texto={`“${oculta.motivo}”`} />
          <p>{oculta.alcance === 'toda' ? 'Tus estrellas ya no cuentan en su promedio.' : 'Tus estrellas siguen contando.'}</p>
        </div>
      ) : yaCalificado ? (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">Ya calificaste esta compra.</p>
      ) : (
        <div id="calificar">
          <CalificarForm ordenId={id} destinatarioId={subasta.vendedor.id} destinatarioNombre={subasta.vendedor.nombreCompleto} productoTitulo={subasta.producto.titulo} />
        </div>
      )}
    />
  );
}
