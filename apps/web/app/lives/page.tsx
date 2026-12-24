import type { Metadata } from 'next';
import { LivesFeed } from '@/components/lives/feed/lives-feed';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Lives | Remata' };

export default async function LivesPage() {
  const actual = await getCurrentUser();
  return <LivesFeed userId={actual.status === 'authenticated' ? actual.user.id : null} ahoraServidor={Date.now()} />;
}
