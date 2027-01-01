import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { MenuPanel } from '@/components/admin/menu-panel';
import { leerNiveles } from '@/lib/admin/niveles';
import { leerPendientes, numerosDe } from '@/lib/admin/pendientes';
import type { Nivel } from '@/lib/admin/secciones';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  let niveles: Nivel[];
  try {
    niveles = await leerNiveles();
  } catch {
    return <FallaAcceso />;
  }
  if (!niveles.length) redirect('/perfil');
  const [usuario, pendientes] = await Promise.all([getCurrentUser(), leerPendientes()]);
  const nombre = usuario.status === 'authenticated' ? usuario.user.profile?.fullName ?? '' : '';
  return (
    <div className="lg:grid lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[232px_minmax(0,1fr)]">
      <MenuPanel niveles={niveles} nombre={nombre} numeros={numerosDe(pendientes)} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
