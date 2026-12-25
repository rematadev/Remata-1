'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import styles from './lives-feed.module.css';

type Props = {
  titulo: string;
  bajada?: string;
  etiquetaCerrar: string;
  encabezadoFijo?: boolean;
  /** Cuando otra hoja está encima, no compite por el foco. */
  enSegundoPlano?: boolean;
  onCerrar(): void;
  children: ReactNode;
  /** Quién abrió la hoja, si al montarla ya perdió el foco. */
  abridor?: HTMLElement | null;
  /** Adónde va el foco si quien abrió ya no existe. */
  alternativa?(): HTMLElement | null;
};

const enfocable = (e: Element | null | undefined): e is HTMLElement =>
  e instanceof HTMLElement && e !== document.body && e.isConnected && !e.matches(':disabled') && !e.closest('[inert]');

/** Hoja inferior sobre <dialog> nativo: atrapa el foco y cierra con Escape. */
export function Hoja({ titulo, bajada, etiquetaCerrar, encabezadoFijo, enSegundoPlano, onCerrar, children, abridor, alternativa }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const vuelta = useRef({ abridor, alternativa });
  vuelta.current = { abridor, alternativa };

  useEffect(() => {
    const dialogo = ref.current;
    const anterior = document.activeElement;
    if (!dialogo) return;
    if (!dialogo.open) {
      if (typeof dialogo.showModal === 'function') dialogo.showModal();
      else dialogo.setAttribute('open', '');
    }
    return () => {
      dialogo.close?.();
      const { abridor: quien, alternativa: otro } = vuelta.current;
      const destino = quien ?? anterior;
      (enfocable(destino) ? destino : otro?.())?.focus();
    };
  }, []);

  // Si el botón enfocado se va o se deshabilita, el foco no puede caer fuera de la hoja.
  useEffect(() => {
    const dialogo = ref.current;
    const foco = document.activeElement;
    if (!enSegundoPlano && dialogo && (!dialogo.contains(foco) || foco?.matches(':disabled'))) {
      dialogo.querySelector<HTMLElement>('[data-cerrar]')?.focus();
    }
  });

  return (
    <dialog
      ref={ref}
      className={styles.dialogo}
      aria-labelledby={id}
      inert={enSegundoPlano}
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
    >
      <div className={styles.hoja}>
        <div className={encabezadoFijo ? `${styles.cab} ${styles.cabFija}` : styles.cab}>
          <div>
            <h2 id={id}>{titulo}</h2>
            {bajada && <p className={styles.meta}>{bajada}</p>}
          </div>
          <button type="button" className={styles.cerrar} data-cerrar="" aria-label={etiquetaCerrar} onClick={onCerrar}>
            <X aria-hidden="true" size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
