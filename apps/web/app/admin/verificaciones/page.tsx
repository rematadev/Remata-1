import { redirect } from 'next/navigation';
import { PanelVerificaciones } from '@/components/admin/panel-verificaciones';
import { consultasAdmin } from '@/lib/admin/consultas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verificaciones | Remata', robots: { index: false, follow: false } };

export default async function VerificacionesPage() {
	if (!(await consultasAdmin())) redirect('/perfil');
	return <PanelVerificaciones />;
}
