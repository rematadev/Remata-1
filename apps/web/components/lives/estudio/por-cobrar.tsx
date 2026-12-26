'use client';

import { formatoCuenta } from '@/lib/lives/feed/reloj';
import { ordenar, urgentes } from '@/lib/lives/estudio/reservas';
import type { Live, ReservaVencida, ReservaVendedor } from '@/lib/lives/estudio/types';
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

function destinoDeReserva(r: ReservaVencida, live: Live | null) {
  if (!live || live.id !== r.liveId || live.estado !== 'en_vivo') return 'El producto volvió a estar en venta.';
  const producto = live.productos.find((p) => p.id === r.liveProductoId);
  if (!producto) return '';
  // Una nueva salida después del cierre también implica que primero volvió a la lista.
  if (!producto.salioEn || (r.resueltaEn && Date.parse(producto.salioEn) > Date.parse(r.resueltaEn))) {
    return `${r.titulo} volvió al final de Siguientes.`;
  }
  return `${r.titulo} quedó en pantalla y volvió a estar disponible.`;
}

export function Vencidas({ vencidas, live, onQuitar }: { vencidas: ReservaVencida[]; live: Live | null; onQuitar(id: string): void }) {
  if (!vencidas.length) return null;
  return (
    <section className={styles.bloque} aria-label="Reservas vencidas o liberadas">
      {vencidas.map((r) => {
        const monto = formatPrecioCentavos(r.precio, r.moneda);
        const destino = destinoDeReserva(r, live);
        const liberada = r.estado === 'liberada';
        return (
          <div key={r.id} className={r.pagoReportado ? styles.urgente : styles.aviso}>
            {r.pagoReportado ? (
              <p role="alert">
                {r.compradorNombre ?? 'Un comprador'} avisó que pagó {monto} por {r.titulo}, pero la reserva {liberada ? 'se liberó' : 'venció'} sin tu
                confirmación. {destino} Revisá si te llegó la plata.
              </p>
            ) : (
              <p role="status">
                {liberada ? 'Se liberó' : 'Venció'} la reserva de {r.compradorNombre ?? 'un comprador'} por {r.titulo} ({monto}). {destino}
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

export function PorCobrar({ reservas, ahora, conQr, onConfirmar }: Props & { conQr: boolean }) {
  if (!reservas.length) return null;
  return (
    <section className={styles.bloque} aria-labelledby="por-cobrar">
      <h2 id="por-cobrar">Por cobrar ({reservas.length})</h2>
      <p className={styles.meta}>{conQr ? 'Se marca vendido solo cuando entra el pago.' : 'Confirmá antes de que venza el plazo. Si vence, el producto se libera.'}</p>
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
                <p className={!conQr && r.pagoReportadoEn ? styles.avisado : styles.meta}>
                  {conQr ? 'Esperando el pago' : r.pagoReportadoEn ? 'Avisó que pagó' : 'Todavía no avisó el pago'}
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
              {!conQr && <button
                type="button"
                className={`${styles.btn} ${r.pagoReportadoEn ? styles.pri : styles.sec}`}
                aria-label={`Confirmar pago de ${r.compradorNombre}`}
                disabled={resta <= 0}
                onClick={() => onConfirmar(r)}
              >
                Confirmar
              </button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
