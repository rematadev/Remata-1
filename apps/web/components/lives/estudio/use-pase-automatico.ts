'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { EstadoLiveProducto } from '@/lib/supabase/types';

type Props = {
  liveId: string | null;
  id: string | null;
  estado: EstadoLiveProducto | undefined;
  venceEn: string | null;
  activo: boolean;
  haySiguiente: boolean;
  pasar(desde: string): boolean;
};

type Pase = { segundos: number; esperando: boolean };

export function usePaseAutomatico({ liveId, id, estado, venceEn, activo, haySiguiente, pasar }: Props) {
  const [pase, setPase] = useState<Pase | null>(null);
  const anterior = useRef<{ liveId: string | null; id: string | null; estado: Props['estado']; venceEn: string | null } | null>(null);
  const acciones = useRef<{ esperar(): void; pasarYa(): void; cancelar(): void } | null>(null);
  const alPasar = useRef(pasar);
  alPasar.current = pasar;

  useLayoutEffect(() => {
    const antes = anterior.current;
    anterior.current = { liveId, id, estado, venceEn };
    setPase(null);
    // Nunca se rearma por volver a la pestaña, recargar, o agregar a una lista vacía.
    if (!activo || !haySiguiente || !id || !liveId || estado !== 'reservado' ||
      antes?.liveId !== liveId || antes.id !== id ||
      (antes.estado === 'reservado' && antes.venceEn === venceEn)) return;

    const desde = id;
    const plazo = Date.now() + 5000;
    let timer: ReturnType<typeof setTimeout>;
    let cancelado = false;
    function frenar() {
      cancelado = true;
      clearTimeout(timer);
    }
    function enviar() {
      if (!cancelado && alPasar.current(desde)) {
        frenar();
        setPase(null);
      }
    }
    function latido() {
      if (cancelado) return;
      clearTimeout(timer);
      const resta = plazo - Date.now();
      if (resta <= 0) {
        enviar();
        // Otra acción de pantalla puede estar en curso. Su resultado cambia el producto o deja seguir el pase.
        if (!cancelado) timer = setTimeout(latido, 150);
        return;
      }
      const segundos = Math.ceil(resta / 1000);
      setPase({ segundos, esperando: false });
      timer = setTimeout(latido, resta - (segundos - 1) * 1000);
    }
    acciones.current = {
      esperar() {
        if (cancelado) return;
        frenar();
        setPase({ segundos: 0, esperando: true });
      },
      pasarYa: enviar,
      cancelar() { frenar(); setPase(null); },
    };
    latido();
    document.addEventListener('visibilitychange', latido);
    return () => {
      frenar();
      acciones.current = null;
      document.removeEventListener('visibilitychange', latido);
    };
  }, [liveId, id, estado, venceEn, activo, haySiguiente]);

  return {
    pase,
    esperar: () => acciones.current?.esperar(),
    pasarYa: () => acciones.current?.pasarYa(),
    cancelar: () => acciones.current?.cancelar(),
  };
}
