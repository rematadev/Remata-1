import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PaginaLegal } from '@/components/legales/pagina-legal';
import { legalesCompletos, RESPONSABLE } from '@/lib/legales/responsable';
import { PRIVACIDAD } from '@/lib/legales/textos';
import { pagosActivos } from '@/lib/pagos/queries';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Política de Privacidad | Remata' };

export default async function PrivacidadPage() {
  if (!legalesCompletos()) notFound();
  return <PaginaLegal documento={PRIVACIDAD} responsable={RESPONSABLE} pagos={await pagosActivos()} />;
}
