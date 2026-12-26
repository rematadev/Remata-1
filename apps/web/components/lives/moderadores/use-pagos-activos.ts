'use client';

import { useCallback, useEffect, useState } from 'react';
import { conLimite } from '@/lib/lives/feed/con-limite';

/** undefined hasta la primera respuesta. Vuelve a preguntar cada vez que cambia `cuando`. */
export function usePagosActivos(leer: (() => Promise<boolean | null>) | null, cuando: unknown) {
  const [activos, setActivos] = useState<boolean>();
  useEffect(() => {
    if (!leer) return;
    let vigente = true;
    void conLimite(Promise.resolve().then(leer)).catch(() => null)
      .then((v) => { if (vigente) setActivos((previo) => v ?? previo ?? false); });
    return () => { vigente = false; };
  }, [leer, cuando]);
  const marcar = useCallback(() => setActivos(true), []);
  return [activos, marcar] as const;
}
