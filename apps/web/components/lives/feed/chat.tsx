'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SendHorizontal } from 'lucide-react';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import type { Live, Mensaje } from '@/lib/lives/feed/types';
import styles from './lives-feed.module.css';

export function ListaChat({ live, mensajes, propios, activo }: { live: Live; mensajes: Mensaje[]; propios: string[]; activo: boolean }) {
  const lista = useRef<HTMLUListElement>(null);
  const visibles = mensajes.filter((m) => !live.mensajesOcultos.includes(m.id));

  const siguiendo = useRef(true);
  const seguido = useRef<string>(undefined);
  // Por identidad: con la lista llena la cantidad ya no cambia.
  const ultimo = visibles.at(-1)?.id;
  const enviado = propios.at(-1);
  const propio = visibles.some((m) => m.id === enviado) ? enviado : undefined;

  const bajar = () => {
    if (siguiendo.current && lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  };

  useLayoutEffect(() => {
    if (propio && propio !== seguido.current) {
      seguido.current = propio;
      siguiendo.current = true;
    }
    bajar();
  }, [ultimo, propio]);

  // El pie puede achicar el chat sin que llegue nada.
  useLayoutEffect(() => {
    if (!lista.current || typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(bajar);
    observador.observe(lista.current);
    return () => observador.disconnect();
  }, []);

  return (
    <ul
      ref={lista}
      className={styles.chat}
      aria-label="Chat"
      tabIndex={activo && visibles.length > 0 ? 0 : -1}
      onScroll={(e) => {
        const caja = e.currentTarget;
        siguiendo.current = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 24;
      }}
    >
      {visibles.map((m) => (
        <li key={m.id}>
          <b className={m.esVendedor ? styles.vende : undefined}>
            {propios.includes(m.id) ? 'Vos' : m.autorNombre}
            {m.esVendedor ? ' · vende' : m.esModerador ? ' · ayuda' : ''}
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
