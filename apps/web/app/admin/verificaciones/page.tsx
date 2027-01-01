import { FallaAcceso } from '@/components/admin/falla-acceso';
import { PanelVerificaciones } from '@/components/admin/panel-verificaciones';
import { exigirSeccion } from '@/lib/admin/acceso';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Identidades | Remata', robots: { index: false, follow: false } };

export default async function VerificacionesPage() {
	if (!(await exigirSeccion('identidades'))) return <FallaAcceso />;
	return <PanelVerificaciones />;
}
