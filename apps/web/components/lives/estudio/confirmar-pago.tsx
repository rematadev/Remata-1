'use client';

import { useEffect, useRef, useState } from 'react';
import { Hoja } from '@/components/lives/feed/hoja';
import { mensajeDeConfirmacion } from '@/lib/lives/estudio/reservas';
import type { ReservaVendedor, Resultado } from '@/lib/lives/estudio/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import styles from './estudio.module.css';

type Props = {
  reserva: ReservaVendedor;
  vencida: boolean;
  /** Ya no figura entre las reservas abiertas. */
  cerrada: boolean;
  /** El producto ya figura vendido: lo confirmó un moderador u otra pantalla. */
  vendida: boolean;
  /** Se envió una confirmación y no sabemos si la venta quedó registrada. */
  dudosa: boolean;
  onDuda(reservaId: string, hay: boolean): void;
  confirmar(reservaId: string): Promise<Resultado>;
  onVendido(reserva: ReservaVendedor): void;
  onVendidaAfuera(reserva: ReservaVendedor): void;
  onCerrar(): void;
};

const CERRADA = 'Esta reserva ya se cerró: el comprador la liberó o se resolvió desde otro lado. Desde acá no se registró ninguna venta.';
const DUDOSA =
  'Esta reserva ya se cerró. Se cortó la conexión mientras confirmabas, así que la venta puede haber quedado registrada. Antes de devolver la plata o volver a ofrecer el producto, fijate en «Ventas en lives», en Mis publicaciones.';

export function ConfirmarPago({ reserva, vencida, cerrada, vendida, dudosa, onDuda, confirmar, onVendido, onVendidaAfuera, onCerrar }: Props) {
  const [recibida, setRecibida] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<{ codigo: string | null; error: string } | null>(null);
  const alVenderse = useRef(onVendidaAfuera);
  alVenderse.current = onVendidaAfuera;
  // Vendida desde otro lado: no queda nada por confirmar y la hoja se cierra sola.
  const cerrarSola = cerrada && vendida && !enviando;
  useEffect(() => {
    if (cerrarSola) alVenderse.current(reserva);
  }, [cerrarSola, reserva]);
  const monto = formatPrecioCentavos(reserva.precio, reserva.moneda);
  const esDefinitivo = (p: { codigo: string | null } | null) => p?.codigo === 'RESERVA_VENCIDA' || p?.codigo === 'RESERVA_CERRADA';
  // Con una confirmación sin respuesta solo el servidor puede decir que no hubo venta:
  // el reloj no alcanza y se deja reintentar.
  const porFuera = enviando
    ? null
    : vencida && !dudosa
      ? { codigo: 'RESERVA_VENCIDA', error: '' }
      : cerrada
        ? { codigo: 'RESERVA_CERRADA', error: dudosa ? DUDOSA : CERRADA }
        : null;
  const problema = esDefinitivo(fallo) ? fallo : (porFuera ?? fallo);
  const definitivo = esDefinitivo(problema);

  async function enviar() {
    setEnviando(true);
    setFallo(null);
    onDuda(reserva.id, true);
    try {
      const salida = await confirmar(reserva.id);
      if (salida.ok) return onVendido(reserva);
      // Un rechazo con código aclara este intento, pero no uno anterior sin respuesta.
      if (salida.codigo === 'RESERVA_VENCIDA' || (salida.codigo && !dudosa)) onDuda(reserva.id, false);
      setFallo(dudosa && salida.codigo === 'RESERVA_CERRADA' ? { ...salida, error: DUDOSA } : salida);
    } catch (error) {
      console.error('estudio: no se pudo confirmar el pago', error);
      setFallo({ codigo: null, error: 'No pudimos confirmar. Revisá tu conexión e intentá de nuevo.' });
    }
    setEnviando(false);
  }

  return (
    <Hoja titulo="¿Te llegó la plata?" etiquetaCerrar="Cerrar sin confirmar" onCerrar={onCerrar}>
      <p>
        <b>{reserva.compradorNombre}</b> tiene que pagarte <b>{monto}</b> por <b>{reserva.titulo}</b>.
      </p>
      {problema && (
        <p role="alert" className={styles.error}>
          {mensajeDeConfirmacion(problema.codigo, problema.error, reserva.compradorNombre)}
        </p>
      )}
      {!definitivo && (
        <>
          <p>
            Confirmá solo si ya te llegó la plata. No se puede deshacer: la venta queda registrada
            {reserva.enSubasta ? ', la subasta se cancela y avisamos a quienes pujaron' : ''}.
          </p>
          <label className={styles.casilla}>
            <input type="checkbox" checked={recibida} onChange={(e) => setRecibida(e.target.checked)} />
            Sí, ya recibí {monto}
          </label>
          <button type="button" className={`${styles.btn} ${styles.pri}`} disabled={!recibida || enviando} onClick={enviar}>
            {enviando ? 'Confirmando…' : 'Confirmar venta'}
          </button>
        </>
      )}
      <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={onCerrar}>
        {definitivo ? 'Entendido' : 'Todavía no'}
      </button>
    </Hoja>
  );
}
