'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { useEffect, useRef, useState } from 'react';
import { NombreVendedor } from '@/components/identidad/nombre-vendedor';
import { Hoja } from '@/components/lives/feed/hoja';
import { LARGO_BUSQUEDA, TEXTO_MOTIVO, type ResultadoLive } from '@/lib/lives/buscar/types';
import { conLimite } from '@/lib/lives/feed/con-limite';
import styles from '@/components/lives/feed/lives-feed.module.css';
import propios from './buscar-lives.module.css';

const PAUSA_ESCRIBIR_MS = 300;

type Props = {
  inicial: string;
  buscar(texto: string): Promise<ResultadoLive[]>;
  /** false si el live ya no está al aire. */
  onElegir(liveId: string, sigue: () => boolean): Promise<boolean>;
  onCerrar(): void;
  abridor: HTMLElement | null;
  alternativa(): HTMLElement | null;
};

type Respuesta = { q: string; lives: ResultadoLive[] | null };

export function BuscarLives({ inicial, buscar, onElegir, onCerrar, abridor, alternativa }: Props) {
  const [texto, setTexto] = useState(inicial);
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  const [intento, setIntento] = useState(0);
  const [aviso, setAviso] = useState('');
  const [abriendo, setAbriendo] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const abierto = useRef(true);
  const q = texto.trim();
  const actual = respuesta?.q === q ? respuesta : null;

  useEffect(() => {
    abierto.current = true;
    // Con un tag ya elegido no se abre el teclado encima de los resultados.
    if (!inicial) campo.current?.focus();
    return () => {
      abierto.current = false;
    };
  }, [inicial]);

  useEffect(() => {
    setRespuesta(null);
    setAviso('');
    if (!q) return;
    let vigente = true;
    const espera = setTimeout(() => {
      conLimite(buscar(q))
        .then((lives) => vigente && setRespuesta({ q, lives }))
        .catch(() => {
          console.error('feed: no se pudo buscar lives');
          if (vigente) setRespuesta({ q, lives: null });
        });
    }, PAUSA_ESCRIBIR_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [q, buscar, intento]);

  async function elegir(id: string) {
    setAviso('');
    setAbriendo(true);
    try {
      if (!(await onElegir(id, () => abierto.current))) setAviso('Ese live ya no está al aire.');
      else if (abierto.current) onCerrar();
    } catch {
      console.error('feed: no se pudo abrir el live');
      setAviso('No pudimos abrir el live. Intentá de nuevo.');
    }
    setAbriendo(false);
  }

  return (
    <Hoja titulo="Buscar lives" etiquetaCerrar="Cerrar el buscador" encabezadoFijo onCerrar={onCerrar} abridor={abridor} alternativa={alternativa}>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          ref={campo} type="search" className={propios.campo} aria-label="Buscar lives" placeholder="Por ejemplo: bebé"
          value={texto} maxLength={LARGO_BUSQUEDA} enterKeyHint="search" onChange={(e) => setTexto(e.target.value)}
        />
      </form>
      {aviso && <p className={styles.error} role="alert">{aviso}</p>}
      {!q ? (
        <p className={styles.meta}>Escribí lo que querés ver en vivo.</p>
      ) : !actual ? (
        <p className={styles.meta} role="status">Buscando…</p>
      ) : !actual.lives ? (
        <>
          <p className={styles.error} role="alert">No pudimos buscar. Revisá tu conexión e intentá de nuevo.</p>
          <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => setIntento((i) => i + 1)}>Reintentar</button>
        </>
      ) : !actual.lives.length ? (
        <>
          <p role="status">No hay lives al aire con “{q}”.</p>
          <Link className={`${styles.btn} ${styles.sec}`} href={`/subastas?q=${encodeURIComponent(q)}` as Route}>Buscar en subastas</Link>
        </>
      ) : (
        <ul className={propios.resultados} aria-label="Lives encontrados">
          {actual.lives.map((live) => (
            <li key={live.id}>
              <button type="button" className={propios.resultado} disabled={abriendo} onClick={() => void elegir(live.id)}>
                <strong>{live.titulo}</strong>
                <NombreVendedor nombre={live.vendedorNombre} verificado={live.vendedorVerificado} className={styles.meta} />
                {live.tags.length > 0 && <span className={propios.tags}>{live.tags.map((t) => <span key={t}>#{t}</span>)}</span>}
                {TEXTO_MOTIVO[live.motivo] && <span className={styles.estado}>{TEXTO_MOTIVO[live.motivo]}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Hoja>
  );
}
