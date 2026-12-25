'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { conLimite } from '@/lib/lives/feed/con-limite';

/** La última lectura manda, incluso si la respuesta de otra llega después de una baja. */
export function useConsulta<T>(leer: (() => Promise<T>) | null, inicial: T | null = null) {
  const [datos, setDatos] = useState<T | null>(inicial);
  const [fallo, setFallo] = useState(false);
  const pedido = useRef(0);
  const refrescar = useCallback(async () => {
    if (!leer) return;
    const nro = ++pedido.current;
    try {
      const resultado = await conLimite(leer());
      if (nro === pedido.current) { setDatos(resultado); setFallo(false); }
    } catch {
      if (nro === pedido.current) setFallo(true);
    }
  }, [leer]);

  useEffect(() => {
    const volver = () => { if (document.visibilityState === 'visible') void refrescar(); };
    void refrescar();
    document.addEventListener('visibilitychange', volver);
    return () => { ++pedido.current; document.removeEventListener('visibilitychange', volver); };
  }, [refrescar]);
  return { datos, fallo, refrescar };
}
