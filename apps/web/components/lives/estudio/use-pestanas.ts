'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Mensaje = { tipo: 'tomo' | 'pregunto' | 'emito' | 'solte'; liveId: string; de?: string };

/** Una sola pestaña del navegador transmite cada live: la última que lo toma. */
export function usePestanas(liveId: string | null, emitiendo: boolean, alPerder: () => void) {
  const canal = useRef<BroadcastChannel | null>(null);
  const [yo] = useState(() => Math.random().toString(36).slice(2));
  const [emisora, setEmisora] = useState<{ de?: string } | null>(null);
  const actual = useRef({ liveId, emitiendo, alPerder });
  actual.current = { liveId, emitiendo, alPerder };
  const tomado = useRef<string | null>(null);

  const decir = useCallback((tipo: Mensaje['tipo'], id: string) => canal.current?.postMessage({ tipo, liveId: id, de: yo }), [yo]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const abierto = new BroadcastChannel('remata-estudio');
    canal.current = abierto;
    abierto.onmessage = ({ data }: MessageEvent<Mensaje>) => {
      const { liveId: propio, emitiendo: emito, alPerder: perder } = actual.current;
      const id = tomado.current ?? propio;
      if (!id || data.liveId !== id) return;
      if (data.tipo === 'pregunto') {
        if (emito) decir('emito', id);
      } else if (data.tipo === 'solte') {
        setEmisora((e) => (e?.de === data.de ? null : e));
      } else {
        setEmisora({ de: data.de });
        if (data.tipo === 'tomo' && emito) {
          tomado.current = null;
          perder();
        }
      }
    };
    const irse = () => tomado.current && decir('solte', tomado.current);
    window.addEventListener('pagehide', irse);
    return () => {
      irse();
      window.removeEventListener('pagehide', irse);
      abierto.close();
      canal.current = null;
    };
  }, [decir]);

  useEffect(() => {
    if (liveId) decir('pregunto', liveId);
  }, [liveId, decir]);

  useEffect(() => {
    if (!emitiendo) return;
    return () => {
      if (tomado.current) decir('solte', tomado.current);
      tomado.current = null;
    };
  }, [emitiendo, decir]);

  const tomar = useCallback(
    (id: string) => {
      tomado.current = id;
      setEmisora(null);
      decir('tomo', id);
    },
    [decir],
  );

  return { otraEmite: emisora !== null && !emitiendo, tomar };
}
