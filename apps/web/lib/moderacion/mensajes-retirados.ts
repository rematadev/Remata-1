'use client';

import { useEffect, useState } from 'react';
import { consultar } from './acciones';

type Aviso = { accion: string; objetivo_id: string; live_id: string | null; motivo: string };

/** Motivo de cada mensaje propio que Remata ocultó en este live. Solo pregunta si hay alguno oculto. */
export function useMensajesRetirados(liveId: string, ocultos: string[], userId: string | null, activo: boolean) {
  const [retirados, setRetirados] = useState<Record<string, string>>({});
  const clave = activo && userId ? ocultos.join() : '';
  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    consultar('mis_avisos_remata', {})
      .then((data) => {
        const avisos = (data as { avisos?: Aviso[] } | null)?.avisos ?? [];
        if (vigente) {
          setRetirados(Object.fromEntries(avisos
            .filter((a) => a.accion === 'mensaje_ocultado' && a.live_id === liveId)
            .map((a) => [a.objetivo_id, a.motivo])));
        }
      })
      .catch(() => console.error('chat: no se pudieron leer los avisos de Remata'));
    return () => { vigente = false; };
  }, [clave, liveId]);
  return userId ? retirados : {};
}
