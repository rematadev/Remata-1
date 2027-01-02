import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSubastaById } from '@/lib/subastas/queries';
import { finalizarSubastaSiVencio, vencerReservasLive } from '@/lib/subastas/finalizar';
import { getPujasBySubasta } from '@/lib/subastas/queries-pujas';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { SubastaDetailView } from '@/components/subastas/subasta-detail-view';
import styles from '@/components/subastas/subasta-detail-view.module.css';
import { formatPrecio } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import { VistaAbierta } from '@/components/vistas/vista-abierta';
import { ModerarSubasta } from '@/components/moderacion/moderar-subasta';
import { SubastaRetirada } from '@/components/moderacion/subasta-retirada';
import { leerRetirada } from '@/lib/moderacion/retirada';
import { leerCorreccion } from '@/lib/moderacion/correccion';

type SubastaDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: SubastaDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const subasta = await getSubastaById(id);

  if (!subasta) {
    return { title: 'Subasta no encontrada | Remata' };
  }

  const precio = formatPrecio(subasta.precioActual);
  const condicion = CONDICION_LABELS[subasta.producto.condicion];
  const titulo = `${subasta.producto.titulo} — ${precio} | Remata`;
  const vendedor = subasta.vendedor.tiendaSlug ? `@${subasta.vendedor.tiendaSlug}` : subasta.vendedor.nombreCompleto;
  const descripcion = `${condicion} · ${subasta.totalPujas} pujas · ${vendedor}. ${subasta.producto.descripcion}`;
  const foto = subasta.producto.fotos[0] ?? undefined;

  return {
    title: titulo,
    description: descripcion.slice(0, 160),
    openGraph: {
      title: titulo,
      description: descripcion.slice(0, 160),
      images: foto ? [{ url: foto, width: 600, height: 450, alt: subasta.producto.titulo }] : [],
      type: 'website',
    },
    twitter: {
      card: foto ? 'summary_large_image' : 'summary',
      title: titulo,
      description: descripcion.slice(0, 160),
      images: foto ? [foto] : [],
    },
  };
}

export default async function SubastaDetailPage({ params }: SubastaDetailPageProps) {
  const { id } = await params;

  await vencerReservasLive();
  // Respaldo del cron: cerrar la subasta si ya venció antes de leerla.
  await finalizarSubastaSiVencio(id);

  const [subasta, pujas, userLookup] = await Promise.all([
    getSubastaById(id),
    getPujasBySubasta(id),
    getCurrentUser()
  ]);

  const userId = userLookup.status === 'authenticated' ? userLookup.user.id : null;

  if (!subasta) {
    const retirada = userId ? await leerRetirada(id, userId) : null;
    if (retirada) return <SubastaRetirada subastaId={id} retirada={retirada} />;
    notFound();
  }

  const correccion = await leerCorreccion(id, userId);

  return (
    <main className={styles.page}>
      <SubastaDetailView
        subasta={subasta}
        pujasIniciales={pujas}
        userId={userId}
        correccion={correccion}
        equipo={userId && userId !== subasta.vendedor.id ? <ModerarSubasta subastaId={subasta.id} /> : null}
      />
      {subasta.estado === 'activa' && <VistaAbierta tipo="subasta" id={subasta.id} />}
    </main>
  );
}
