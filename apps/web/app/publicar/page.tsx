import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Route } from 'next';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getBorrador } from '@/lib/publicar/borradores';
import { PublicarForm } from './publicar-form';

export const dynamic = 'force-dynamic';

type PublicarPageProps = {
  searchParams: Promise<{ producto?: string | string[] }>;
};

export default async function PublicarPage({ searchParams }: PublicarPageProps) {
  const { producto } = await searchParams;
  const productoId = Array.isArray(producto) ? producto[0] : producto;
  const currentUser = await getCurrentUser();
  const destino = productoId === undefined
    ? '/publicar'
    : encodeURIComponent(`/publicar?producto=${encodeURIComponent(productoId)}`);

  if (currentUser.status !== 'authenticated') {
    redirect(`/auth?redirect=${destino}` as Route);
  }

  if (!currentUser.user.profile) {
    redirect(`/auth/completar-perfil?redirect=${destino}` as Route);
  }

  const borrador = productoId === undefined ? null : await getBorrador(currentUser.user.id, productoId);

  return (
    <main className="container-shell py-8 sm:py-10">
      <div className="mx-auto max-w-2xl">

        {/* Header */}
        <div className="mb-8">
          <div className="section-tag mb-2">{borrador?.tipo === 'ok' ? 'Sin publicar' : 'Nueva publicación'}</div>
          <h1 className="text-3xl font-bold text-remata-ink">Publicar subasta</h1>
          {(!borrador || borrador.tipo === 'ok') && (
            <p className="mt-1.5 text-sm text-remata-stone">
              {borrador
                ? 'Revisá los datos, sobre todo la categoría, y tu producto entra en subasta inmediatamente.'
                : 'Completá los datos y tu producto entra en subasta inmediatamente.'}
            </p>
          )}
          {!borrador && (
            <Link href={'/lives/estudio' as Route} className="button-secondary mt-4 w-full sm:w-auto">
              Prefiero vender en vivo
            </Link>
          )}
        </div>

        {/* Formulario */}
        <div className="rounded-2xl border border-remata-stone/10 bg-white p-5 shadow-[var(--shadow-card)] sm:p-7">
          {borrador && borrador.tipo !== 'ok' ? (
            <div className="flex flex-col gap-4">
              <p role="alert" className="feedback-error">
                {borrador.tipo === 'error'
                  ? 'No pudimos cargar el producto. Recargá la página.'
                  : borrador.mensaje}
              </p>
              <Link href="/mis-subastas" className="button-secondary">
                Ir a Mis publicaciones
              </Link>
            </div>
          ) : (
            <PublicarForm usuarioId={currentUser.user.id} borrador={borrador?.borrador} />
          )}
        </div>

      </div>
    </main>
  );
}
