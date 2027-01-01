import { redirect } from 'next/navigation';
import { Equipo } from '@/components/admin/equipo';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Equipo | Remata', robots: { index: false, follow: false } };

export default async function EquipoPage() {
  if (!(await exigirSeccion('equipo'))) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const [{ data, error }, usuario] = await Promise.all([admin.equipo(), getCurrentUser()]);
  return (
    <Equipo miembros={error || !data?.ok ? null : data.equipo ?? []}
      yo={usuario.status === 'authenticated' ? usuario.user.id : ''} />
  );
}
