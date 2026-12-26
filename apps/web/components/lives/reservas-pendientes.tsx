import Link from 'next/link';
import type { Route } from 'next';
import { contarReservasAbiertas } from '@/lib/lives/reservas-abiertas';
import { pagosActivos } from '@/lib/pagos/queries';

const ROLES = {
  vendedor: {
    una: 'Tenés 1 reserva de un live por cobrar.',
    varias: (n: number) => `Tenés ${n} reservas de lives por cobrar.`,
    detalle: 'Si no confirmás el pago a tiempo, el producto vuelve a estar en venta.',
    fallo: 'No pudimos revisar si tenés reservas por cobrar.',
    boton: 'Ir al estudio',
    href: '/lives/estudio' as Route,
  },
  comprador: {
    una: 'Tenés 1 reserva de un live por pagar.',
    varias: (n: number) => `Tenés ${n} reservas de lives por pagar.`,
    detalle: 'Si se vence el plazo, el producto vuelve a estar en venta.',
    fallo: 'No pudimos revisar si tenés reservas por pagar.',
    boton: 'Ver en Lives',
    href: '/lives' as Route,
  },
};

/** El camino de vuelta a una reserva cuando ya no estás en la pantalla del live. */
export async function ReservasPendientes({ userId, rol }: { userId: string; rol: keyof typeof ROLES }) {
  const cantidad = await contarReservasAbiertas(userId, rol);
  if (cantidad === 0) return null;
  const textos = ROLES[rol];
  // Con QR el vendedor no confirma nada: la venta se marca sola.
  const detalle = rol === 'vendedor' && cantidad !== null && await pagosActivos()
    ? 'Se marcan vendidas solas cuando entra el pago. Si no pagan a tiempo, el producto vuelve a estar en venta.'
    : textos.detalle;
  return (
    <section
      aria-label="Reservas de lives"
      className="mt-4 flex flex-col gap-3 rounded-2xl border-2 border-remata-red-live bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      {cantidad === null ? (
        <p role="alert" className="text-sm font-semibold text-remata-ink">{textos.fallo}</p>
      ) : (
        <div>
          <p className="text-sm font-bold text-remata-ink">{cantidad === 1 ? textos.una : textos.varias(cantidad)}</p>
          <p className="text-sm text-remata-stone">{detalle}</p>
        </div>
      )}
      <Link href={textos.href} className="button-primary shrink-0 px-5">{textos.boton}</Link>
    </section>
  );
}
