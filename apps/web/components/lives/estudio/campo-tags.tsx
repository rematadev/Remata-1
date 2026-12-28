'use client';

import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { MAXIMO_TAGS, NOTA_TAGS, sugerirTags } from '@/lib/lives/tags';
import type { ControlTags } from './use-tags';
import styles from './estudio.module.css';

export function CampoTags({ control, subcategorias }: { control: ControlTags; subcategorias: string[] }) {
  const { tags, texto, listo, invalido, error, reintento } = control;
  const id = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  /** El botón tocado desaparece: el foco pasa al que ocupa su lugar. */
  const foco = useRef<{ grupo: 'chip' | 'sugerencia'; indice: number } | null>(null);
  const sugeridos = listo && tags.length < MAXIMO_TAGS ? sugerirTags(subcategorias, tags) : [];

  useEffect(() => {
    if (!foco.current) return;
    const botones = raiz.current?.querySelectorAll<HTMLButtonElement>(`[data-${foco.current.grupo}]`);
    const destino = botones?.[Math.min(foco.current.indice, botones.length - 1)];
    foco.current = null;
    (destino ?? campo.current)?.focus();
  }, [tags]);

  return (
    <div ref={raiz} className={styles.bloque}>
      <div className={styles.campo}>
        <label htmlFor={id}>Tags (opcional)</label>
        <div className={styles.filaTag}>
          <input
            id={id}
            ref={campo}
            value={texto}
            readOnly={!listo}
            enterKeyHint="done"
            aria-invalid={invalido ? true : undefined}
            aria-describedby={`${id}-nota ${id}-cuenta${invalido ? ` ${id}-invalido` : ''}`}
            onChange={(e) => control.escribir(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              e.preventDefault();
              control.agregarEscrito();
            }}
          />
          <button type="button" className={`${styles.btn} ${styles.sec}`} aria-label="Agregar tag" disabled={!listo} onClick={control.agregarEscrito}>
            Agregar
          </button>
        </div>
      </div>
      <p id={`${id}-nota`} className={styles.meta}>{NOTA_TAGS}</p>
      <p id={`${id}-cuenta`} className={styles.meta} role="status">{tags.length} de {MAXIMO_TAGS}</p>
      {invalido && <p id={`${id}-invalido`} role="alert" className={styles.error}>{invalido}</p>}
      {tags.length > 0 && (
        <ul className={styles.chips} aria-label="Tus tags">
          {tags.map((tag, indice) => (
            <li key={tag}>
              <button type="button" data-chip="" className={`${styles.btn} ${styles.sec}`} aria-label={`Quitar tag ${tag}`}
                onClick={() => { foco.current = { grupo: 'chip', indice }; control.quitar(tag); }}>
                {tag} <X aria-hidden="true" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {sugeridos.length > 0 && (
        <div className={styles.chips} role="group" aria-label="Tags sugeridos">
          <span className={styles.meta}>Sugeridos:</span>
          {sugeridos.map((tag, indice) => (
            <button key={tag} type="button" data-sugerencia="" className={`${styles.btn} ${styles.sec}`} aria-label={`Agregar tag sugerido ${tag}`}
              onClick={() => { foco.current = { grupo: 'sugerencia', indice }; control.agregar(tag); }}>
              + {tag}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {reintento && <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={control.reintentar}>{reintento}</button>}
    </div>
  );
}
