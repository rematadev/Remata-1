import { FallaAcceso } from '@/components/admin/falla-acceso';
import { PanelPagos } from '@/components/admin/panel-pagos';
import { exigirSeccion } from '@/lib/admin/acceso';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pagos | Remata', robots: { index: false, follow: false } };

export default async function PagosPage() {
	if (!(await exigirSeccion('pagos'))) return <FallaAcceso />;
	return <PanelPagos />;
}
