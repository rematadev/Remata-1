import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="container-shell flex min-h-[60vh] flex-col items-center justify-center py-12 text-center">
      <p
        className="text-8xl font-black text-remata-sand"
        style={{ fontFamily: 'var(--font-display)' }}
        aria-hidden="true"
      >
        404
      </p>
      <h1 className="mt-2 text-4xl font-bold text-remata-ink">
        Página no encontrada
      </h1>
      <p className="mt-3 max-w-sm text-sm text-remata-stone leading-relaxed">
        La página que buscás no existe, fue movida o nunca existió. Revisá la URL o volvé al inicio.
      </p>
      <div className="mt-8 flex gap-3">
        <Link href="/" className="button-primary px-6 text-sm">
          Ir al inicio
        </Link>
        <Link href="/subastas" className="button-secondary px-6 text-sm">
          Ver subastas
        </Link>
      </div>
    </main>
  );
}
