'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { EyeOff, SendHorizontal } from 'lucide-react';
import { VentanaDenuncia } from '@/components/denuncias/denunciar';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import type { Live, Mensaje } from '@/lib/lives/feed/types';
import { useMensajesRetirados } from '@/lib/moderacion/mensajes-retirados';
import { MensajeChat } from '../mensaje-chat';
import mensaje from '../mensaje-chat.module.css';
import styles from './lives-feed.module.css';

export function ListaChat({ live, mensajes, propios, activo, userId = null }: {
  live: Live; mensajes: Mensaje[]; propios: string[]; activo: boolean; userId?: string | null;
}) {
  const lista = useRef<HTMLUListElement>(null);
  // Fuera de la lista: el mensaje puede salir del chat mientras se escribe la denuncia.
  const [denunciado, setDenunciado] = useState<Mensaje | null>(null);
  const visibles = mensajes.filter((m) => !live.mensajesOcultos.includes(m.id));
  const retirados = useMensajesRetirados(live.id, live.mensajesOcultos, userId, activo);
  // Al recargar ya no se puede leer el mensaje: su aviso queda al final.
  const sinMensaje = Object.keys(retirados).filter((id) => !mensajes.some((m) => m.id === id));
  const aviso = (id: string) => (
    <li key={id} className={styles.retirado}>
      <b><EyeOff size={18} aria-hidden="true" />Remata ocultó tu mensaje</b>
      <span>Motivo: “{retirados[id]}”</span>
    </li>
  );

  const siguiendo = useRef(true);
  const seguido = useRef<string>(undefined);
  // Por identidad: con la lista llena la cantidad ya no cambia.
  const ultimo = visibles.at(-1)?.id;
  const enviado = propios.at(-1);
  const propio = visibles.some((m) => m.id === enviado) ? enviado : undefined;

  // Tab llega al mensaje más nuevo que se puede denunciar; las flechas recorren los demás.
  const denunciable = visibles.filter((m) => !propios.includes(m.id) && retirados[m.id] === undefined).at(-1)?.id;
  const moverse = (e: KeyboardEvent<HTMLUListElement>) => {
    const paso = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    const botones = [...e.currentTarget.querySelectorAll('button')];
    const donde = botones.indexOf(e.target as HTMLButtonElement);
    if (!paso || donde < 0) return;
    e.preventDefault();
    botones[donde + paso]?.focus();
  };

  const bajar = () => {
    if (siguiendo.current && lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  };

  useLayoutEffect(() => {
    if (propio && propio !== seguido.current) {
      seguido.current = propio;
      siguiendo.current = true;
    }
    bajar();
  }, [ultimo, propio, sinMensaje.length]);

  // El pie puede achicar el chat sin que llegue nada.
  useLayoutEffect(() => {
    if (!lista.current || typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(bajar);
    observador.observe(lista.current);
    return () => observador.disconnect();
  }, []);

  return (
    <>
    <ul
      ref={lista}
      className={`${styles.chat} ${mensaje.sobreVideo}`}
      aria-label="Chat"
      tabIndex={activo && (visibles.length > 0 || sinMensaje.length > 0) ? 0 : -1}
      onKeyDown={moverse}
      onScroll={(e) => {
        const caja = e.currentTarget;
        siguiendo.current = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 24;
      }}
    >
      {mensajes.map((m) => {
        if (retirados[m.id] !== undefined) return aviso(m.id);
        return live.mensajesOcultos.includes(m.id) ? null : (
          <li key={m.id}>
            <MensajeChat mensaje={m} propio={propios.includes(m.id)} />
            {!propios.includes(m.id) && (
              <button type="button" className={styles.denunciar} aria-label={`Denunciar el mensaje de ${m.autorNombre}`}
                tabIndex={activo && m.id === denunciable ? 0 : -1} onClick={() => setDenunciado(m)} />
            )}
          </li>
        );
      })}
      {sinMensaje.map(aviso)}
    </ul>
    {denunciado && (
      <VentanaDenuncia tipo="mensaje" id={denunciado.id} titulo={denunciado.autorNombre} detalle={`“${denunciado.texto}”`}
        volver={`/lives/${live.id}`} onCerrar={() => setDenunciado(null)} />
    )}
    </>
  );
}

export function FormChat({ live, userId, silenciado = false, onEnviar, children }: {
  live: Live;
  userId: string | null;
  /** No se muestra el campo, pero lo escrito se conserva. */
  silenciado?: boolean;
  onEnviar(texto: string): Promise<boolean>;
  children: ReactNode;
}) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const id = `mensaje-${live.id}`;

  return (
    <div className={`${styles.acc} ${silenciado ? styles.soloCatalogo : ''}`}>
      {!userId ? (
        <Link className={`${styles.btn} ${styles.ingresar}`} href={buildAuthPath('/auth', `/lives/${live.id}`)}>
          Ingresá para escribir
        </Link>
      ) : live.estado !== 'en_vivo' ? (
        <p className={styles.ingresar}>El chat cerró</p>
      ) : silenciado ? null : (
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
