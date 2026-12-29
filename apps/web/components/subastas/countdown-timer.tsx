'use client';

import { useEffect, useState } from 'react';
import { tiempoRestante, nivelUrgencia } from '@/lib/subastas/format';

type CountdownTimerProps = {
  finalizaEn: string;
  className?: string;
};

export function CountdownTimer({ finalizaEn, className = '' }: CountdownTimerProps) {
  const [tiempo, setTiempo] = useState(() => tiempoRestante(finalizaEn));
  const [urgencia, setUrgencia] = useState(() => nivelUrgencia(finalizaEn));

  useEffect(() => {
    const interval = setInterval(() => {
      setTiempo(tiempoRestante(finalizaEn));
      setUrgencia(nivelUrgencia(finalizaEn));
    }, 1000);
    return () => clearInterval(interval);
  }, [finalizaEn]);

  const esTerminada = tiempo === 'Terminó';

  return (
    <span
      // El segundo puede cambiar entre el servidor y el navegador.
      suppressHydrationWarning
      className={`
        inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums
        ${urgencia === 'critica'
          ? 'animate-pulse bg-red-600 text-white'
          : urgencia === 'alta'
            ? 'bg-remata-orange text-white'
            : esTerminada
              ? 'bg-remata-sand text-remata-stone'
              : 'bg-remata-ink/70 text-white backdrop-blur-sm'
        }
        ${className}
      `}
    >
      {/* Siempre en el árbol: si el cierre cae entre servidor y navegador, solo cambia la clase. */}
      <span
        suppressHydrationWarning
        className={`h-1.5 w-1.5 rounded-full ${esTerminada ? 'hidden' : 'inline-block'} ${
          urgencia === 'critica'
            ? 'bg-white'
            : urgencia === 'alta'
              ? 'bg-white/80'
              : 'bg-remata-orange'
        }`}
      />
      {tiempo}
    </span>
  );
}
