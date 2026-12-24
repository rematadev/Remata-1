import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LivesFeed } from '@/components/lives/feed/lives-feed';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Lives | Remata' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const actual = await getCurrentUser();
  return (
    <LivesFeed
      userId={actual.status === 'authenticated' ? actual.user.id : null}
      primeroId={id.toLowerCase()}
      ahoraServidor={Date.now()}
    />
  );
}
