'use client';

import { useEffect } from 'react';

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function GlobalError({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error('[Remata Error]', error);
  }, [error]);

  return (
    <main className="container-shell flex min-h-[60vh] flex-col items-center justify-center py-12 text-center">
      <div
        className="avatar-amber mb-6 h-20 w-20 text-3xl"
        aria-hidden="true"
      >
        ⚡
      </div>
      <h1 className="text-4xl font-bold text-remata-ink">
        Algo salió mal
      </h1>
      <p className="mt-3 max-w-sm text-sm text-remata-stone leading-relaxed">
        Tuvimos un problema cargando esta página. Podés intentar de nuevo o volver al inicio.
      </p>
      {error.digest && (
        <p className="mt-2 font-mono text-xs text-remata-stone/50">
          Ref: {error.digest}
        </p>
      )}
      <div className="mt-8 flex gap-3">
        <button onClick={reset} className="button-primary px-6 text-sm">
          Intentar de nuevo
        </button>
        <a href="/" className="button-secondary px-6 text-sm">
          Ir al inicio
        </a>
      </div>
    </main>
  );
}
