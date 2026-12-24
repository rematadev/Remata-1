'use client';

import { useState, type ReactNode } from 'react';
import { EyeOff, Mic, MicOff, Pencil, Plus, RefreshCw } from 'lucide-react';
import type { EstadoEmision } from '@/lib/lives/estudio/emision';
import type { Live, Mensaje } from '@/lib/lives/estudio/types';
import type { ProductoLive } from '@/lib/lives/feed/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { Foto } from './foto';
import type { Camara } from './use-camara';
import styles from './estudio.module.css';

type Props = {
  live: Live;
  mensajes: Mensaje[];
  emision: EstadoEmision;
  camara: Camara;
  vista: ReactNode;
  /** Avisos y reservas: van arriba del producto. */
  children: ReactNode;
  onTerminar(): void;
  onTransmitir(): void;
  onMostrar(liveProductoId: string | null): void;
  onPrecio(producto: ProductoLive): void;
  onAgregar(): void;
  onOcultar(mensajeId: string): void;
};

const ESTADO_PRODUCTO = { disponible: 'En venta', reservado: 'Reservado', vendido: 'Vendido' };

const ROTULO: Record<EstadoEmision['fase'], string> = {
  inactiva: 'Sin transmitir',
  conectando: 'Conectando…',
  al_aire: 'En vivo',
  reconectando: 'Reconectando…',
  fallo: 'Sin transmitir',
  terminada: 'Terminado',
};

export function EnVivo(props: Props) {
  const { live, mensajes, emision, camara, vista, children } = props;
  const [chatOculto, setChatOculto] = useState(false);
  const mostrado = live.productos.find((p) => p.id === live.productoMostradoId) ?? null;
  const visibles = mensajes.filter((m) => !live.mensajesOcultos.includes(m.id));
  const sinEmitir = emision.fase === 'inactiva' || emision.fase === 'fallo';

  return (
    <main className={styles.aire}>
      <h1 className={styles.sr}>{live.titulo}</h1>
      <div className={styles.escenario}>
        {vista}
        <div className={styles.barra}>
          <span className={emision.fase === 'al_aire' ? styles.vivo : styles.pill} role="status">
            {ROTULO[emision.fase]}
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
          <ul className={styles.chat} aria-label="Chat" tabIndex={0}>
            {[...visibles].reverse().map((m) => (
              <li key={m.id}>
                <p>
                  <b>{m.esVendedor ? 'Vos' : m.autorNombre}</b> {m.texto}
                </p>
                <button type="button" className={styles.ocultar} aria-label={`Ocultar mensaje de ${m.autorNombre}`} onClick={() => props.onOcultar(m.id)}>
                  Ocultar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.panel}>
        {sinEmitir && (
          <div className={styles.urgente}>
            <p role={emision.fase === 'fallo' ? 'alert' : undefined}>
              {emision.fase === 'fallo' ? emision.error : 'Tu live sigue abierto y no estás transmitiendo.'}
            </p>
            <button type="button" className={`${styles.btn} ${styles.pri}`} disabled={!camara.stream} onClick={props.onTransmitir}>
              {emision.fase === 'fallo' ? 'Reintentar' : 'Retomar transmisión'}
            </button>
          </div>
        )}
        {emision.fase === 'reconectando' && <p role="alert" className={styles.aviso}>Se cortó la conexión. Estamos reconectando tu video.</p>}
        {children}
        <section className={styles.bloque} aria-label="Producto en pantalla">
          {mostrado ? (
            <>
              <div className={styles.ahora}>
                <Foto src={mostrado.foto} />
                <div>
                  <h2>{mostrado.titulo}</h2>
                  <p className={styles.precio}>{formatPrecioCentavos(mostrado.precio, mostrado.moneda)}</p>
                  <p className={styles.meta}>
                    {ESTADO_PRODUCTO[mostrado.estado]}
                    {mostrado.pujaMasAlta !== null && mostrado.estado === 'disponible' && `, puja más alta ${formatPrecioCentavos(mostrado.pujaMasAlta)}`}
                    {mostrado.pujaMasAlta !== null && mostrado.estado === 'reservado' && ', subasta en pausa'}
                  </p>
                </div>
              </div>
              <div className={styles.dos}>
                <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={mostrado.estado !== 'disponible'} onClick={() => props.onPrecio(mostrado)}>
                  <Pencil aria-hidden="true" size={18} /> Cambiar precio
                </button>
                <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => props.onMostrar(null)}>
                  Ocultar producto
                </button>
              </div>
            </>
          ) : (
            <p className={styles.meta}>No estás mostrando ningún producto.</p>
          )}
        </section>
        <section className={styles.bloque} aria-labelledby="tira">
          {/* Carga rápida se monta junto a "Agregar". */}
          <h2 id="tira">Productos del live</h2>
          <ul className={styles.tira}>
            {live.productos.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={p.id === mostrado?.id}
                  aria-label={`Mostrar ${p.titulo}, ${formatPrecioCentavos(p.precio, p.moneda)}, ${ESTADO_PRODUCTO[p.estado]}`}
                  onClick={() => props.onMostrar(p.id)}
                >
                  <Foto src={p.foto} />
                  <span className={styles.recorte}>{p.titulo}</span>
                  <b>{formatPrecioCentavos(p.precio, p.moneda)}</b>
                  <span className={styles.meta}>{ESTADO_PRODUCTO[p.estado]}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={props.onAgregar}>
                <Plus aria-hidden="true" size={24} />
                <span>Agregar</span>
              </button>
            </li>
          </ul>
        </section>
        <p className={styles.meta}>Dejá esta pantalla abierta: si salís o bloqueás el teléfono, el video puede cortarse.</p>
      </div>
    </main>
  );
}
