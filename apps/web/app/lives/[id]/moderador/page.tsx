import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PantallaModerador } from '@/components/lives/moderadores/pantalla';
import { accesoEstudio } from '@/lib/lives/estudio/acceso';
import { crearFuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { UUID } from '@/lib/lives/moderadores/modelo';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ayuda en el live | Remata', robots: { index: false, follow: false } };

export default async function ModeradorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acceso = await accesoEstudio();
  if (acceso.tipo !== 'listo') return <PantallaModerador liveId={id} acceso={acceso.tipo} userId={null} />;
  const cliente = await createServerSupabaseClient();
  if (!cliente && process.env.NODE_ENV !== 'production') return <PantallaModerador liveId={id} acceso="listo" userId={null} mock />;
  if (!UUID.test(id)) notFound();
  if (!cliente || !acceso.userId) return <PantallaModerador liveId={id} acceso="error" userId={null} />;
  const inicial = await crearFuenteModeracion(cliente, acceso.userId).ayuda(id.toLowerCase()).catch(() => null);
  return <PantallaModerador key={id} liveId={id.toLowerCase()} acceso={inicial ? 'listo' : 'error'} userId={acceso.userId} inicial={inicial} />;
}
