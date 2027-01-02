'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Silencio } from '@/lib/moderacion/silencio';

/** `volvio`: estuvo silenciada en esta pantalla y ya puede escribir. */
export function useSilencio(leer: () => Promise<Silencio | null>, consultar: boolean, ahora: number) {
  const [estado, setEstado] = useState<{ silencio: Silencio | null; volvio: boolean }>({ silencio: null, volvio: false });
  const poner = useCallback((silencio: Silencio | null) => {
    setEstado((antes) => ({ silencio, volvio: !silencio && (!!antes.silencio || antes.volvio) }));
  }, []);
  const olvidar = useCallback(() => setEstado({ silencio: null, volvio: false }), []);
  const actual = useRef({ leer, ahora });
  actual.current = { leer, ahora };

  useEffect(() => {
    if (!consultar) return;
    let vigente = true;
    // Si la consulta falla no se bloquea el chat: al enviar, la base vuelve a decidir.
    const preguntar = () => {
      actual.current.leer()
        .then((s) => { if (vigente) poner(s); })
        .catch((error: unknown) => console.error('feed: no se pudo saber si puede escribir', error));
    };
    preguntar();
    window.addEventListener('focus', preguntar);
    return () => { vigente = false; window.removeEventListener('focus', preguntar); };
  }, [consultar, poner]);

  useEffect(() => {
    const hasta = estado.silencio?.hasta;
    if (!hasta) return;
    const resta = Date.parse(hasta) - actual.current.ahora;
    // Vencido según este reloj pero no según la base: el cartel se queda un rato.
    const espera = setTimeout(() => poner(null), resta > 0 ? resta : 60_000);
    return () => clearTimeout(espera);
  }, [estado.silencio, poner]);

  return { ...estado, poner, olvidar };
}
