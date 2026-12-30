import Link from 'next/link';
import type { Route } from 'next';
import { NombreVendedor } from '@/components/identidad/nombre-vendedor';
import { TEXTO_MOTIVO, type ResultadoLive } from '@/lib/lives/buscar/types';
import styles from './lives-encontrados.module.css';

export function LivesEncontrados({ lives }: { lives: ResultadoLive[] }) {
  if (!lives.length) return null;
  return (
    <section className={styles.seccion} aria-labelledby="lives-encontrados">
      <h2 id="lives-encontrados" className={styles.titulo}>En vivo ahora</h2>
      <ul className={styles.fila}>
        {lives.map((live) => (
          <li key={live.id}>
            <Link className={styles.live} href={`/lives/${live.id}` as Route}>
              <strong>{live.titulo}</strong>
              <NombreVendedor nombre={live.vendedorNombre} verificado={live.vendedorVerificado} className={styles.meta} />
              {live.tags.length > 0 && <span className={styles.tags}>{live.tags.map((t) => <span key={t}>#{t}</span>)}</span>}
              {TEXTO_MOTIVO[live.motivo] && <span className={styles.motivo}>{TEXTO_MOTIVO[live.motivo]}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
