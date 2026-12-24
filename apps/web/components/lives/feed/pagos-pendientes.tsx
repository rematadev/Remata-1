import { formatoCuenta } from '@/lib/lives/feed/reloj';
import type { Reserva } from '@/lib/lives/feed/types';
import styles from './lives-feed.module.css';

/** Reservas abiertas que no están a la vista en la tarjeta del producto. */
export function PagosPendientes({ reservas, excepto, ahora, onVerPago }: {
  reservas: Reserva[];
  excepto?: string;
  ahora: number;
  onVerPago(reservaId: string): void;
}) {
  return reservas
    .filter((r) => r.estado === 'abierta' && r.liveProductoId !== excepto)
    .map((r) => (
      <button key={r.id} type="button" data-pago={r.id} className={`${styles.btn} ${styles.pri} ${styles.pendiente}`} onClick={() => onVerPago(r.id)}>
        Pagar {r.titulo} · {formatoCuenta(Date.parse(r.venceEn) - ahora)}
      </button>
    ));
}
