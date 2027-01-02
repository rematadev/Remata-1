import Link from 'next/link';

export default function TiendaNoDisponible() {
  return (
    <main className="container-shell flex min-h-[60vh] flex-col items-center justify-center py-12 text-center">
      <h1 className="text-3xl font-bold text-remata-ink">Esta tienda no está disponible</h1>
      <p className="mt-3 text-sm text-remata-stone">Podés seguir viendo las subastas de Remata.</p>
      <Link href="/subastas" className="button-primary mt-8 inline-flex min-h-11 items-center px-6 text-sm">
        Ver subastas
      </Link>
    </main>
  );
}
