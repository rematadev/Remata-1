import { after } from 'next/server';
import { FallaAcceso } from '@/components/admin/falla-acceso';
import { InicioPanel } from '@/components/admin/inicio-panel';
import { exigirSeccion } from '@/lib/admin/acceso';
import { leerPendientes } from '@/lib/admin/pendientes';
import { limpiarCanalesFinalizados } from '@/lib/lives/canales';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Panel de Remata | Remata', robots: { index: false, follow: false } };

export default async function AdminPage() {
  const niveles = await exigirSeccion('inicio');
  if (!niveles) return <FallaAcceso />;
  // Las restricciones se aplican fuera de la web: aquí se cortan los streams que dejaron.
  after(() => limpiarCanalesFinalizados());
  return <InicioPanel pendientes={await leerPendientes()} ahora={Date.now()} />;
}
