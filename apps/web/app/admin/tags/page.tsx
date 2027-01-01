import { redirect } from 'next/navigation';
import { TagsLives } from '@/components/admin/tags-lives';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { exigirSeccion } from '@/lib/admin/acceso';
import { consultasAdmin } from '@/lib/admin/consultas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tags de lives | Remata', robots: { index: false, follow: false } };

export default async function TagsPage() {
  if (!(await exigirSeccion('tags'))) return <FallaAcceso />;
  const admin = await consultasAdmin();
  if (!admin) redirect('/perfil');
  const { data, error } = await admin.tags();
  return (
    <main className="container-shell max-w-4xl space-y-4 py-6 text-remata-ink">
      <TagsLives lives={error || !data?.ok ? null : data.lives ?? []} />
    </main>
  );
}
