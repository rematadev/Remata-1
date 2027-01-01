'use client';

import { useRouter } from 'next/navigation';
import { secundario } from '@/components/cobros/comun';

export function FallaAcceso() {
  const router = useRouter();
  return (
    <main className="container-shell flex max-w-xl flex-col gap-3 py-8 text-remata-ink">
      <p role="alert" className="font-semibold">No pudimos comprobar tu permiso. Revisá tu conexión y volvé a intentar.</p>
      <button type="button" className={secundario} onClick={() => router.refresh()}>Reintentar</button>
    </main>
  );
}
