import { redirect, notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getOrdenLive } from '@/lib/subastas/queries-ordenes-live';
import { EntregaComprador } from '@/components/envios/entrega-comprador';
import { EntregaVendedor } from '@/components/envios/entrega-vendedor';

export const dynamic = 'force-dynamic';

export default async function OrdenLivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect(`/auth?redirect=/ordenes/live/${id}`);
  }

  const userId = currentUser.user.id;
  const orden = await getOrdenLive(id, userId);
  if (!orden) notFound();

  const datos = { ordenId: orden.id, usuarioId: userId, titulo: orden.producto.titulo, foto: orden.producto.foto ?? undefined };

  return orden.vendedor.id === userId
    ? <EntregaVendedor {...datos} />
    : <EntregaComprador {...datos} vendedor={orden.vendedor.nombreCompleto} />;
}
