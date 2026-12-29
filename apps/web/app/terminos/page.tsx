import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PaginaLegal } from '@/components/legales/pagina-legal';
import { legalesCompletos, RESPONSABLE } from '@/lib/legales/responsable';
import { TERMINOS } from '@/lib/legales/textos';
import { pagosActivos } from '@/lib/pagos/queries';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Términos de Servicio | Remata' };

export default async function TerminosPage() {
  if (!legalesCompletos()) notFound();
  return <PaginaLegal documento={TERMINOS} responsable={RESPONSABLE} pagos={await pagosActivos()} />;
}
