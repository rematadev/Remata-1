'use client';

import { useEffect, useRef, useState } from 'react';

type Bloqueo = { release(): Promise<void> };

/** Cuidados mientras se transmite: pantalla encendida, aviso al salir y al volver de segundo plano. */
export function useAlAire(activo: boolean, alQuererSalir: () => void) {
  const [estuvoOculta, setEstuvoOculta] = useState(false);
  const salir = useRef(alQuererSalir);
  salir.current = alQuererSalir;

  useEffect(() => {
    if (!activo) return;
    let cerrado = false;
    let bloqueo: Bloqueo | null = null;
    let oculta = false;

    async function despertar() {
      const api = (navigator as { wakeLock?: { request(tipo: 'screen'): Promise<Bloqueo> } }).wakeLock;
      if (!api) return;
      try {
        const nuevo = await api.request('screen');
        if (cerrado) await nuevo.release();
        else bloqueo = nuevo;
      } catch (error) {
        console.warn('estudio: no se pudo mantener la pantalla encendida', error instanceof Error ? error.name : error);
      }
    }
    const visibilidad = () => {
      if (document.visibilityState === 'hidden') {
        oculta = true;
        return;
      }
      if (oculta) setEstuvoOculta(true);
      oculta = false;
      // El navegador suelta el bloqueo al ocultar la pestaña.
      void despertar();
    };
    const antes = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    // Atrás no recarga la página: se guarda una sola entrada extra para poder preguntar.
    const guardarEntrada = () => {
      if (window.history.state?.estudioAlAire) return;
      window.history.pushState({ estudioAlAire: true }, '', window.location.href);
    };
    const atras = () => {
      guardarEntrada();
      salir.current();
    };

    void despertar();
    guardarEntrada();
    document.addEventListener('visibilitychange', visibilidad);
    window.addEventListener('beforeunload', antes);
    window.addEventListener('popstate', atras);
    return () => {
      cerrado = true;
      void bloqueo?.release();
      document.removeEventListener('visibilitychange', visibilidad);
      window.removeEventListener('beforeunload', antes);
      window.removeEventListener('popstate', atras);
    };
  }, [activo]);

  return { estuvoOculta, entendido: () => setEstuvoOculta(false) };
}
