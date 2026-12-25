'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { conLimite } from '@/lib/lives/feed/con-limite';

/** Agrupa los disparos que llegan durante una lectura en una sola lectura posterior. */
function enSerie<T>(leer: () => Promise<T>) {
  let actual: Promise<T> | null = null;
  let siguiente: Promise<T> | null = null;
  let generacion = 0;
  function iniciar() {
    const pedido = Promise.resolve().then(leer);
    actual = pedido;
    const liberar = () => { actual = null; };
    void pedido.then(liberar, liberar);
    // conLimite no cancela el original: la cola espera al original, no al temporizador.
    return conLimite(pedido);
  }
  return {
    pedir() {
      if (siguiente) return siguiente;
      if (!actual) return iniciar();
      const version = generacion;
      const continuar = () => {
        if (version !== generacion) throw Error('La consulta se cerró.');
        siguiente = null;
        return iniciar();
      };
      return (siguiente = actual.then(continuar, continuar));
    },
    cancelar() { generacion++; siguiente = null; },
  };
}

/** La última lectura manda, incluso si la respuesta de otra llega después de una baja. */
export function useConsulta<T>(leer: (() => Promise<T>) | null, inicial: T | null = null, sinCruces = false) {
  const [datos, setDatos] = useState<T | null>(inicial);
  const [fallo, setFallo] = useState(false);
  const pedido = useRef(0);
  const ultima = useRef<Promise<void> | null>(null);
  const cola = useMemo(() => sinCruces && leer ? enSerie(leer) : null, [leer, sinCruces]);
  const refrescar = useCallback(async () => {
    if (!leer) return;
    const consultar = leer;
    const nro = ++pedido.current;
    async function actualizar() {
      try {
        const resultado = await (cola ? cola.pedir() : conLimite(consultar()));
        if (nro === pedido.current) { setDatos(resultado); setFallo(false); }
      } catch {
        if (nro === pedido.current) setFallo(true);
      }
    }
    let vigente = actualizar();
    if (!cola) return vigente;
    ultima.current = vigente;
    await vigente;
    // Una confirmación que espera la relectura no debe usar datos que el propio hook descartó.
    while (ultima.current && ultima.current !== vigente) {
      vigente = ultima.current;
      await vigente;
    }
  }, [cola, leer]);

  useEffect(() => {
    const volver = () => { if (document.visibilityState === 'visible') void refrescar(); };
    void refrescar();
    document.addEventListener('visibilitychange', volver);
    return () => {
      ++pedido.current;
      ultima.current = null;
      cola?.cancelar();
      document.removeEventListener('visibilitychange', volver);
    };
  }, [cola, refrescar]);
  return { datos, fallo, refrescar };
}
