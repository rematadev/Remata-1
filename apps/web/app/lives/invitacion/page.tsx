import type { Metadata } from 'next';
import { InvitacionPorEnlace } from '@/components/lives/moderadores/invitacion';
import { accesoEstudio } from '@/lib/lives/estudio/acceso';
import { hasSupabaseEnv } from '@/lib/supabase/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Invitación para ayudar | Remata',
  referrer: 'no-referrer',
  robots: { index: false, follow: false, nocache: true },
};

export default async function InvitacionPage() {
  const acceso = await accesoEstudio();
  return <InvitacionPorEnlace acceso={acceso.tipo} mock={process.env.NODE_ENV !== 'production' && !hasSupabaseEnv()} />;
}
