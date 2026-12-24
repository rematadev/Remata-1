'use client';

import { useEffect, useRef } from 'react';
import styles from './estudio.module.css';

export function VistaPrevia({ stream, onMedida }: { stream: MediaStream | null; onMedida(ancho: number, alto: number): void }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);

  const medir = () => {
    const video = ref.current;
    if (video?.videoWidth) onMedida(video.videoWidth, video.videoHeight);
  };

  // object-fit: cover en 9:16 muestra el mismo recorte que se emite.
  return (
    <div className={styles.cuadro}>
      <video ref={ref} autoPlay muted playsInline aria-label="Vista previa de tu cámara" onLoadedMetadata={medir} onResize={medir} />
    </div>
  );
}
