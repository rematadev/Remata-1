'use client';

import { useState, type ReactNode } from 'react';
import { EyeOff, Mic, MicOff, RefreshCw } from 'lucide-react';
import type { EstadoEmision } from '@/lib/lives/estudio/emision';
import type { Live, Mensaje } from '@/lib/lives/estudio/types';
import { EscribirChat } from './escribir-chat';
import type { Camara } from './use-camara';
import { MensajeChat } from '../mensaje-chat';
import mensaje from '../mensaje-chat.module.css';
import styles from './estudio.module.css';

type Props = {
  live: Live;
  mensajes: Mensaje[];
  emision: EstadoEmision;
  camara: Camara;
  vista: ReactNode;
  /** Otra pestaña tomó la emisión de esta. */
  desplazada: boolean;
  otraEmite: boolean;
  /** Avisos y reservas: van arriba del producto. */
  children: ReactNode;
  onTerminar(): void;
  onTransmitir(): void;
  productos: ReactNode;
  moderadores?: ReactNode;
  tags: ReactNode;
  /** Cuenta para pasar al siguiente: queda siempre a la vista. */
  avisoPase: ReactNode;
  onOcultar(mensajeId: string): void;
  onEscribir(texto: string): Promise<string | null>;
};

const ROTULO: Record<EstadoEmision['fase'], string> = {
  inactiva: 'Sin transmitir',
  conectando: 'Conectando…',
  al_aire: 'En vivo',
  reconectando: 'Reconectando…',
  fallo: 'Sin transmitir',
  terminada: 'Terminado',
};

export function EnVivo(props: Props) {
  const { live, mensajes, emision, camara, vista, desplazada, otraEmite, children } = props;
  const [chatOculto, setChatOculto] = useState(false);
  const visibles = mensajes.filter((m) => !live.mensajesOcultos.includes(m.id));
  const sinEmitir = emision.fase === 'inactiva' || emision.fase === 'fallo';
  const { falta } = camara;
  const sinSenal = falta.video && falta.audio ? 'Sin imagen ni sonido' : falta.video ? 'Sin cámara' : falta.audio ? 'Sin micrófono' : null;
  const rotulo = emision.fase === 'al_aire' && sinSenal ? sinSenal : ROTULO[emision.fase];

  return (
    <main className={styles.aire}>
      <h1 className={styles.sr}>{live.titulo}</h1>
      <div className={styles.escenario}>
        {vista}
        <div className={styles.barra}>
          <span className={rotulo === ROTULO.al_aire ? styles.vivo : styles.pill} role="status">
            {rotulo}
          </span>
          <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={props.onTerminar}>
            Terminar
          </button>
        </div>
        <div className={styles.controles}>
          {camara.camaras.length > 1 && (
            <button type="button" className={styles.ico} aria-label="Cambiar de cámara" onClick={camara.girar}>
              <RefreshCw aria-hidden="true" size={20} />
            </button>
          )}
          <button
            type="button"
            className={`${styles.ico} ${camara.silenciado ? styles.mudo : ''}`}
            aria-label="Silenciar micrófono"
            aria-pressed={camara.silenciado}
            onClick={() => camara.silenciar(!camara.silenciado)}
          >
            {camara.silenciado ? <MicOff aria-hidden="true" size={20} /> : <Mic aria-hidden="true" size={20} />}
          </button>
          <button type="button" className={styles.ico} aria-label="Ocultar el chat de mi pantalla" aria-pressed={chatOculto} onClick={() => setChatOculto((v) => !v)}>
            <EyeOff aria-hidden="true" size={20} />
          </button>
        </div>
        {!chatOculto && visibles.length > 0 && (
          <ul className={`${styles.chat} ${mensaje.sobreVideo}`} aria-label="Chat" tabIndex={0}>
            {[...visibles].reverse().map((m) => (
              <li key={m.id}>
                <MensajeChat mensaje={m} propio={m.esVendedor} />
                <button type="button" className={styles.ocultar} aria-label={`Ocultar mensaje de ${m.autorNombre}`} onClick={() => props.onOcultar(m.id)}>
                  Ocultar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {props.avisoPase}
      <div className={styles.panel}>
        <EscribirChat onEnviar={props.onEscribir} />
        {sinEmitir && (
          <div className={styles.urgente}>
            <p role={emision.fase === 'fallo' ? 'alert' : undefined}>
              {emision.fase === 'fallo'
                ? emision.error
                : desplazada && otraEmite
                  ? 'Esta pestaña dejó de transmitir: ahora se transmite desde otra.'
                  : otraEmite
                    ? 'Estás transmitiendo desde otra pestaña. Si transmitís desde acá, la otra deja de emitir.'
                    : 'Tu live sigue abierto y esta pantalla no está transmitiendo. Si lo estás transmitiendo en otra pestaña o en otro dispositivo, transmitir desde acá puede cortar esa emisión: dejá una sola abierta.'}
            </p>
            <button type="button" className={`${styles.btn} ${styles.pri}`} disabled={!camara.stream || sinSenal !== null} onClick={props.onTransmitir}>
              {otraEmite ? 'Transmitir desde esta pestaña' : emision.fase === 'fallo' ? 'Reintentar' : 'Retomar transmisión'}
            </button>
          </div>
        )}
        {emision.fase === 'reconectando' && <p role="alert" className={styles.aviso}>Se cortó la conexión. Estamos reconectando tu video.</p>}
        {props.moderadores}
        {props.tags}
        {children}
        {props.productos}
        <p className={styles.meta}>Dejá esta pantalla abierta: si salís o bloqueás el teléfono, el video puede cortarse.</p>
      </div>
    </main>
  );
}
