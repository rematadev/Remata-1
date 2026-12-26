import type { Mensaje } from '@/lib/lives/feed/types';
import styles from './mensaje-chat.module.css';

export const iniciales = (nombre: string) => nombre.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0)).join('').toUpperCase();

/** Mensaje sin recuadro: círculo con iniciales, nombre arriba y texto abajo. */
export function MensajeChat({ mensaje: m, propio = false }: { mensaje: Mensaje; propio?: boolean }) {
  const rol = m.esVendedor ? 'vende' : m.esModerador ? 'ayuda' : null;
  return (
    <div className={styles.mensaje}>
      <span className={`${styles.circulo} ${m.esVendedor ? styles.vende : ''}`} aria-hidden="true">{iniciales(m.autorNombre)}</span>
      <p className={styles.cuerpo}>
        <span className={styles.autor}>
          <span className={styles.nombre}>{propio ? 'Vos' : m.autorNombre}</span>
          {rol && <>{' '}<span className={`${styles.rol} ${m.esVendedor ? styles.vende : ''}`}>{rol}</span></>}
        </span>{' '}
        <b className={styles.texto}>{m.texto}</b>
      </p>
    </div>
  );
}
