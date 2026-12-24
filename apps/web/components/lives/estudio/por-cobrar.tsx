'use client';

import { formatoCuenta } from '@/lib/lives/feed/reloj';
import { ordenar, urgentes } from '@/lib/lives/estudio/reservas';
import type { ReservaVencida, ReservaVendedor } from '@/lib/lives/estudio/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import styles from './estudio.module.css';

type Props = { reservas: ReservaVendedor[]; ahora: number; onConfirmar(reserva: ReservaVendedor): void };

export function AvisoUrgente({ reservas, ahora, onConfirmar }: Props) {
  return urgentes(ordenar(reservas), ahora).map((r) => (
    <div key={r.id} className={styles.urgente}>
      {/* La cuenta queda fuera del alert: no se vuelve a anunciar cada segundo. */}
      <p role="alert">{r.compradorNombre} avisó que pagó y se le acaba el tiempo. Revisá y confirmá.</p>
      <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={() => onConfirmar(r)}>
        Revisar ({formatoCuenta(Date.parse(r.venceEn) - ahora)})
      </button>
    </div>
  ));
}

export function Vencidas({ vencidas, onQuitar }: { vencidas: ReservaVencida[]; onQuitar(id: string): void }) {
  if (!vencidas.length) return null;
  return (
    <section className={styles.bloque} aria-label="Reservas vencidas">
      {vencidas.map((r) => {
        const monto = formatPrecioCentavos(r.precio, r.moneda);
        return (
          <div key={r.id} className={r.pagoReportado ? styles.urgente : styles.aviso}>
            {r.pagoReportado ? (
              <p role="alert">
                {r.compradorNombre ?? 'Un comprador'} avisó que pagó {monto} por {r.titulo}, pero la reserva venció sin tu
                confirmación. El producto volvió a estar en venta: revisá si te llegó la plata.
              </p>
            ) : (
              <p role="status">
                Venció la reserva de {r.compradorNombre ?? 'un comprador'} por {r.titulo} ({monto}). El producto volvió a estar
                en venta.
              </p>
            )}
            <button type="button" className={`${styles.btn} ${styles.sec}`} aria-label={`Entendido, quitar aviso de ${r.titulo}`} onClick={() => onQuitar(r.id)}>
              Entendido
            </button>
          </div>
        );
      })}
    </section>
  );
}

export function PorCobrar({ reservas, ahora, onConfirmar }: Props) {
  if (!reservas.length) return null;
  return (
    <section className={styles.bloque} aria-labelledby="por-cobrar">
      <h2 id="por-cobrar">Por cobrar ({reservas.length})</h2>
      <p className={styles.meta}>Confirmá antes de que venza el plazo. Si vence, el producto vuelve a estar en venta.</p>
      <ul className={styles.lista}>
        {ordenar(reservas).map((r) => {
          const resta = Date.parse(r.venceEn) - ahora;
          return (
            <li key={r.id} className={styles.fila}>
              <div>
                <b>
                  {r.compradorNombre} · {formatPrecioCentavos(r.precio, r.moneda)}
                </b>
                <p className={styles.meta}>{r.titulo}</p>
                <p className={r.pagoReportadoEn ? styles.avisado : styles.meta}>
                  {r.pagoReportadoEn ? 'Avisó que pagó' : 'Todavía no avisó el pago'}
                </p>
                <p className={styles.cuenta}>
                  {resta > 0 ? (
                    <>
                      Quedan <b>{formatoCuenta(resta)}</b>
                    </>
                  ) : (
                    'Venció el plazo'
                  )}
                </p>
              </div>
              <button
                type="button"
                className={`${styles.btn} ${r.pagoReportadoEn ? styles.pri : styles.sec}`}
                aria-label={`Confirmar pago de ${r.compradorNombre}`}
                disabled={resta <= 0}
                onClick={() => onConfirmar(r)}
              >
                Confirmar
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
