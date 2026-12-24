import Link from 'next/link';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import styles from './lives-feed.module.css';

export function SesionCerrada({ destino }: { destino: string }) {
  return (
    <p className={styles.toast} role="alert">
      Tu sesión se cerró. <Link className={styles.enlace} href={buildAuthPath('/auth', destino)}>Ingresá de nuevo</Link>
    </p>
  );
}
