import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RUTA_INVITACION } from '@/lib/lives/moderadores/modelo';
import { LivesFeed } from '@/components/lives/feed/lives-feed';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Lives | Remata' };

export default async function LivesPage({ searchParams }: { searchParams: Promise<{ invitacion?: string }> }) {
  if ((await searchParams).invitacion === '1') redirect(RUTA_INVITACION);
  const actual = await getCurrentUser();
  return <LivesFeed mostrarInvitaciones userId={actual.status === 'authenticated' ? actual.user.id : null} ahoraServidor={Date.now()} />;
}
