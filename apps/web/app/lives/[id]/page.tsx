import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { rutaModerador } from '@/lib/lives/moderadores/modelo';
import { LivesFeed } from '@/components/lives/feed/lives-feed';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Lives | Remata' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LivePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ moderador?: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if ((await searchParams).moderador === '1') redirect(rutaModerador(id.toLowerCase()));
  const actual = await getCurrentUser();
  return (
    <LivesFeed
      userId={actual.status === 'authenticated' ? actual.user.id : null}
      primeroId={id.toLowerCase()}
      ahoraServidor={Date.now()}
    />
  );
}
