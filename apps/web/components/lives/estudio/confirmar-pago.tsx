'use client';

import { useState } from 'react';
import { Hoja } from '@/components/lives/feed/hoja';
import { mensajeDeConfirmacion } from '@/lib/lives/estudio/reservas';
import type { ReservaVendedor, Resultado } from '@/lib/lives/estudio/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import styles from './estudio.module.css';

type Props = {
  reserva: ReservaVendedor;
  vencida: boolean;
  confirmar(reservaId: string): Promise<Resultado>;
  onVendido(reserva: ReservaVendedor): void;
  onCerrar(): void;
};

export function ConfirmarPago({ reserva, vencida, confirmar, onVendido, onCerrar }: Props) {
  const [recibida, setRecibida] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<{ codigo: string | null; error: string } | null>(null);
  const monto = formatPrecioCentavos(reserva.precio, reserva.moneda);
  const problema = fallo ?? (vencida && !enviando ? { codigo: 'RESERVA_VENCIDA', error: '' } : null);
  const definitivo = problema?.codigo === 'RESERVA_VENCIDA' || problema?.codigo === 'RESERVA_CERRADA';

  async function enviar() {
    setEnviando(true);
    setFallo(null);
    try {
      const salida = await confirmar(reserva.id);
      if (salida.ok) return onVendido(reserva);
      setFallo(salida);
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
