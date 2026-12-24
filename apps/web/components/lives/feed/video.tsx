'use client';

import { useEffect, useRef, useState } from 'react';
import type { CrearReproductor, EstadoVideo, Reproductor } from '@/lib/lives/feed/reproductor';
import styles from './lives-feed.module.css';

type Props = {
  url: string | null;
  silenciado: boolean;
  crearReproductor: CrearReproductor;
  onSonidoBloqueado(): void;
};

/** Solo se monta en el live visible: desmontarlo libera el reproductor. */
export function Video({ url, silenciado, crearReproductor, onSonidoBloqueado }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const reproductor = useRef<Reproductor | null>(null);
  const [estado, setEstado] = useState<EstadoVideo>('cargando');
  const [intento, setIntento] = useState(0);
  const silenciadoRef = useRef(silenciado);
  const bloqueadoRef = useRef(onSonidoBloqueado);
  silenciadoRef.current = silenciado;
  bloqueadoRef.current = onSonidoBloqueado;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;
    const nuevo = crearReproductor({
      url,
      video,
      silenciado: silenciadoRef.current,
      alCambiar: setEstado,
      alBloquearSonido: () => bloqueadoRef.current(),
    });
    reproductor.current = nuevo;
    return () => {
      reproductor.current = null;
      nuevo.destruir();
    };
  }, [url, intento, crearReproductor]);

  useEffect(() => reproductor.current?.silenciar(silenciado), [silenciado]);

  const fallo = !url || estado === 'error';
  return (
    <>
      <video key={intento} ref={videoRef} className={styles.escena} playsInline muted={silenciado} aria-hidden="true" />
      {(fallo || estado !== 'reproduciendo') && (
        <div className={styles.estadoVideo} role="status">
          <p>
            {fallo ? 'No pudimos cargar el video.' : estado === 'terminado' ? 'La transmisión se cortó.' : 'Cargando video…'}
          </p>
          {url && estado !== 'cargando' && (
            <button
              type="button"
              className={`${styles.btn} ${styles.sec}`}
              aria-label="Reintentar video"
              onClick={() => {
                setEstado('cargando');
                setIntento((i) => i + 1);
              }}
            >
              Reintentar
            </button>
          )}
        </div>
      )}
    </>
  );
}
