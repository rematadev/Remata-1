import { formatoCuenta } from '@/lib/lives/feed/reloj';
import type { Reserva } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';
import { Hoja } from './hoja';
import styles from './lives-feed.module.css';

const porUrgencia = (reservas: Reserva[]) =>
  reservas.filter((r) => r.estado === 'abierta').sort((a, b) => Date.parse(a.venceEn) - Date.parse(b.venceEn));

/**
 * Reservas abiertas que no están a la vista en la tarjeta del producto.
 * Varias se resumen en un botón para no tapar los controles.
 */
export function PagosPendientes({ reservas, excepto, ahora, onVerPago, onVerTodos }: {
  reservas: Reserva[];
  excepto?: string;
  ahora: number;
  onVerPago(reservaId: string): void;
  onVerTodos(): void;
}) {
  const abiertas = porUrgencia(reservas);
  if (!abiertas.some((r) => r.liveProductoId !== excepto)) return null;
  const primera = abiertas[0]!;
  const cuenta = formatoCuenta(Date.parse(primera.venceEn) - ahora);
  const varias = abiertas.length > 1;
  return (
    <button
      type="button"
      data-pago={abiertas.map((r) => r.id).join(' ')}
      className={`${styles.btn} ${styles.pri} ${styles.pendiente}`}
      onClick={() => (varias ? onVerTodos() : onVerPago(primera.id))}
    >
      {varias ? (
        `${abiertas.length} pagos pendientes, el próximo vence en ${cuenta}`
      ) : (
        <>
          <span className={styles.recorte}>Pagar {primera.titulo}</span>
          {' '}
          <span className={styles.cifras}>· {cuenta}</span>
        </>
      )}
    </button>
  );
}

export function ListaPagos({ reservas, ahora, onCerrar, onVerPago, abridor, alternativa }: {
  reservas: Reserva[];
  ahora: number;
  onCerrar(): void;
  onVerPago(reservaId: string): void;
  abridor?: HTMLElement | null;
  alternativa?(): HTMLElement | null;
}) {
  return (
    <Hoja titulo="Pagos pendientes" etiquetaCerrar="Cerrar pagos pendientes" onCerrar={onCerrar} abridor={abridor} alternativa={alternativa}>
      <ul className={styles.lista}>
        {porUrgencia(reservas).map((r, i) => {
          const cuenta = formatoCuenta(Date.parse(r.venceEn) - ahora);
          const verbo = r.pagoReportadoEn ? 'Ver pago' : 'Pagar';
          return (
            <li key={r.id}>
              {r.foto ? <img className={styles.thumb} src={r.foto} alt="" /> : <span className={styles.thumb} />}
              <div>
                <h3>{r.titulo}</h3>
                <p className={styles.precio}>{formatPrecio(r.precio, r.moneda)}</p>
                <p className={`${styles.cifras} ${i === 0 ? styles.estado : styles.meta}`}>
                  {i === 0 ? 'Vence primero · ' : 'Vence en '}{cuenta}
                </p>
              </div>
              <button
                type="button"
                className={`${styles.btn} ${i === 0 ? styles.pri : styles.sec}`}
                aria-label={`${verbo} ${r.titulo} · ${cuenta}`}
                onClick={() => onVerPago(r.id)}
              >
                {verbo}
              </button>
            </li>
          );
        })}
      </ul>
    </Hoja>
  );
}
