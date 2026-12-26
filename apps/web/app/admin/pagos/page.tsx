import { redirect } from 'next/navigation';
import { PanelPagos } from '@/components/admin/panel-pagos';
import { consultasAdmin } from '@/lib/admin/consultas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pagos | Remata', robots: { index: false, follow: false } };

export default async function PagosPage() {
	if (!(await consultasAdmin())) redirect('/perfil');
	return <PanelPagos />;
}
