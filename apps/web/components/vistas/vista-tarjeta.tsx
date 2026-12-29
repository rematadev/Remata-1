'use client';

import { useEffect, useRef } from 'react';
import { observarTarjeta, type TipoVista } from '@/lib/vistas/vistas';

/** Observa al elemento que la contiene: así la tarjeta no necesita un envoltorio. */
export function VistaTarjeta({ tipo, id }: { tipo: TipoVista; id: string }) {
  const marca = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const tarjeta = marca.current?.parentElement;
    if (tarjeta) return observarTarjeta(tarjeta, tipo, id);
  }, [tipo, id]);
  return <span ref={marca} hidden />;
}
