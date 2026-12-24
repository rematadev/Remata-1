'use client';

import { useState } from 'react';
import { SendHorizontal } from 'lucide-react';
import styles from './estudio.module.css';

/** `onEnviar` devuelve el error para mostrar, o null si el mensaje salió. */
export function EscribirChat({ onEnviar }: { onEnviar(texto: string): Promise<string | null> }) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  return (
    <form
      className={styles.escribir}
      onSubmit={async (e) => {
        e.preventDefault();
        const limpio = texto.trim();
        if (!limpio || enviando) return;
        setEnviando(true);
        setError('');
        const fallo = await onEnviar(limpio);
        // Lo que se haya escrito mientras se enviaba no se borra.
        if (fallo === null) setTexto((actual) => (actual === texto ? '' : actual));
        else setError(fallo);
        setEnviando(false);
      }}
    >
      <div>
        <label className={styles.sr} htmlFor="mensaje-estudio">Mensaje para el chat</label>
        <input
          id="mensaje-estudio"
          maxLength={200}
          placeholder="Escribí en el chat…"
          autoComplete="off"
          enterKeyHint="send"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button type="submit" className={styles.ico} aria-label="Enviar mensaje" aria-disabled={enviando}>
          <SendHorizontal aria-hidden="true" size={20} />
        </button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </form>
  );
}
