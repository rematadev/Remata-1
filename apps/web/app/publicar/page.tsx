import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { PublicarForm } from './publicar-form';

export const dynamic = 'force-dynamic';

export default async function PublicarPage() {
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/publicar');
  }

  if (!currentUser.user.profile) {
    redirect('/auth/completar-perfil?redirect=/publicar');
  }

  if (!currentUser.user.profile.isSeller) {
    return (
      <main className="container-shell py-12">
        <div className="mx-auto max-w-md text-center">
          <h1 className="text-3xl font-bold text-remata-ink">Necesitás una tienda</h1>
          <p className="mt-2 text-sm text-remata-stone">
            Para publicar productos necesitás registrarte como vendedor y crear tu tienda.
          </p>
          <a href="/auth/completar-perfil?redirect=/publicar" className="button-primary mt-6 inline-flex">
            Crear mi tienda
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="container-shell py-8 sm:py-10">
      <div className="mx-auto max-w-2xl">

        {/* Header */}
        <div className="mb-8">
          <div className="section-tag mb-2">Nueva publicación</div>
          <h1 className="text-3xl font-bold text-remata-ink">Publicar subasta</h1>
          <p className="mt-1.5 text-sm text-remata-stone">
            Completá los datos y tu producto entra en subasta inmediatamente.
          </p>
        </div>

        {/* Formulario */}
        <div className="rounded-2xl border border-remata-stone/10 bg-white p-5 shadow-[var(--shadow-card)] sm:p-7">
          <PublicarForm />
        </div>

      </div>
    </main>
  );
}
