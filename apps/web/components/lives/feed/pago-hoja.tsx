'use client';

import { useState } from 'react';
import { formatoCuenta } from '@/lib/lives/feed/reloj';
import type { Reserva, Respuesta } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';
import { Hoja } from './hoja';
import styles from './lives-feed.module.css';

type Props = {
  reserva: Reserva;
  ahora: number;
  onCerrar(): void;
  onReportar(): Promise<Respuesta>;
  onLiberar(): Promise<Respuesta>;
  accion(llamada: () => Promise<Respuesta>): Promise<string | null>;
  abridor?: HTMLElement | null;
  alternativa?(): HTMLElement | null;
};

export function PagoHoja({ reserva, ahora, onCerrar, onReportar, onLiberar, accion, abridor, alternativa }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const resta = Date.parse(reserva.venceEn) - ahora;
  const vendedor = reserva.vendedorNombre.split(' ')[0];
  const avisado = Boolean(reserva.pagoReportadoEn);
  const precio = formatPrecio(reserva.precio, reserva.moneda);

  async function ejecutar(llamada: () => Promise<Respuesta>) {
    setEnviando(true);
    setError('');
    setError((await accion(llamada)) ?? '');
    setEnviando(false);
    setConfirmando(false);
  }

  return (
    <Hoja titulo="¡Es tuyo! Pagalo ahora" etiquetaCerrar="Seguir viendo el live" onCerrar={onCerrar} abridor={abridor} alternativa={alternativa}>
      <div className={styles.resumen}>
        {reserva.foto && <img className={styles.thumb} src={reserva.foto} alt="" />}
        <div>
          <h3>{reserva.titulo}</h3>
          <p className={styles.precioGrande}>{precio}</p>
        </div>
      </div>
      <p>
        Te quedan <strong className={styles.cifras}>{formatoCuenta(resta)}</strong> para completar el pago.
      </p>
      <p className={styles.aviso} role="status">
        {avisado
          ? `Le avisamos a ${vendedor}. El producto es tuyo cuando confirme que le llegó el pago; el plazo sigue corriendo.`
          : `El pago se arregla con quien vende mientras definimos el proveedor de pagos. Pagale ${precio} a ${vendedor} y tocá “Ya pagué”. ${vendedor} tiene que confirmar el pago antes de que termine el plazo.`}
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {confirmando ? (
        <>
          <p><strong>¿Soltar este producto?</strong> Para volver a comprarlo en este live, vas a necesitar que quien vende te lo permita.</p>
          <button type="button" className={`${styles.btn} ${styles.pri}`} disabled={enviando} onClick={() => ejecutar(onLiberar)}>
            Sí, soltarlo
          </button>
          <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => setConfirmando(false)}>
            Seguir con mi reserva
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className={`${styles.btn} ${styles.pri} ${styles.grande}`}
            disabled={avisado || enviando || resta <= 0}
            onClick={() => ejecutar(onReportar)}
          >
            {avisado ? 'Aviso enviado' : enviando ? 'Enviando…' : 'Ya pagué'}
          </button>
          {!avisado && (
            <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={enviando} onClick={() => setConfirmando(true)}>
              Ya no lo quiero
            </button>
          )}
        </>
      )}
    </Hoja>
  );
}
