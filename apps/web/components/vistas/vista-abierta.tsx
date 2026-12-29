'use client';

import { useEffect } from 'react';
import { mirar, type TipoVista } from '@/lib/vistas/vistas';

/** Lo que está abierto en pantalla mientras esto está montado. */
export function VistaAbierta({ tipo, id }: { tipo: TipoVista; id: string }) {
  useEffect(() => mirar(tipo, id), [tipo, id]);
  return null;
}
