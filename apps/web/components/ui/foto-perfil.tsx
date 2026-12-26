'use client';

import { useState, type ReactNode } from 'react';
import { urlFotoPerfil } from '@/lib/auth/foto-perfil';

/** Llena el círculo que la contiene. Sin foto, o si no carga, se ven las iniciales. */
export function FotoPerfil({ ruta, children }: { ruta?: string | null; children: ReactNode }) {
  const [rota, setRota] = useState<string | null>(null);
  const url = urlFotoPerfil(ruta);
  if (!url || rota === url) return children;
  return (
    <img
      src={url}
      alt=""
      className="block h-full w-full rounded-full object-cover"
      // Pudo fallar antes de que la página respondiera: ahí onError ya no avisa.
      ref={(img) => { if (img?.complete && !img.naturalWidth && img.currentSrc) setRota(url); }}
      onError={() => setRota(url)}
    />
  );
}
