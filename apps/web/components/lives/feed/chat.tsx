'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SendHorizontal } from 'lucide-react';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import type { Live, Mensaje } from '@/lib/lives/feed/types';
import styles from './lives-feed.module.css';

export function ListaChat({ live, mensajes, propios, activo }: { live: Live; mensajes: Mensaje[]; propios: string[]; activo: boolean }) {
  const lista = useRef<HTMLUListElement>(null);
  const visibles = mensajes.filter((m) => !live.mensajesOcultos.includes(m.id));

  useEffect(() => {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }, [visibles.length]);

  return (
    <ul ref={lista} className={styles.chat} aria-label="Chat" tabIndex={activo && visibles.length > 0 ? 0 : -1}>
      {visibles.map((m) => (
        <li key={m.id}>
          <b>
            {propios.includes(m.id) ? 'Vos' : m.autorNombre}
            {m.esVendedor ? ' · vende' : ''}
          </b>{' '}
          <span>{m.texto}</span>
        </li>
      ))}
    </ul>
  );
}

export function FormChat({ live, userId, onEnviar, children }: {
  live: Live;
  userId: string | null;
  onEnviar(texto: string): Promise<boolean>;
  children: ReactNode;
}) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const id = `mensaje-${live.id}`;

  return (
    <div className={styles.acc}>
      {!userId ? (
        <Link className={`${styles.btn} ${styles.ingresar}`} href={buildAuthPath('/auth', `/lives/${live.id}`)}>
          Ingresá para escribir
        </Link>
      ) : live.estado !== 'en_vivo' ? (
        <p className={styles.ingresar}>El chat cerró</p>
      ) : (
        <form
          className={styles.msg}
          onSubmit={async (e) => {
            e.preventDefault();
            const limpio = texto.trim();
            if (!limpio || enviando) return;
            setEnviando(true);
            if (await onEnviar(limpio)) setTexto('');
            setEnviando(false);
          }}
        >
          <label className={styles.sr} htmlFor={id}>Mensaje</label>
          <input id={id} maxLength={200} placeholder="Escribí…" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button type="submit" className={styles.ico} aria-label="Enviar mensaje" aria-disabled={enviando}>
            <SendHorizontal aria-hidden="true" size={21} />
          </button>
        </form>
      )}
      {children}
    </div>
  );
}
