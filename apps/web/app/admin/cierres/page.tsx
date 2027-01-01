import { redirect } from 'next/navigation';
import { CierresFallidos } from '@/components/admin/cierres-fallidos';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cierres con falla | Remata', robots: { index: false, follow: false } };

export default async function CierresPage() {
  if (!(await exigirSeccion('cierres'))) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const { data, error } = await admin.cierres();
  return (
    <main className="container-shell max-w-4xl space-y-4 py-6 text-remata-ink">
      <CierresFallidos cierres={error || !data?.ok ? null : data.cierres ?? []} />
    </main>
  );
}
