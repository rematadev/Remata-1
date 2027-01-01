'use client';

import { useEffect, useState, type ReactNode } from 'react';

const CLAVE = 'remata-avisos-cerrados';

function cerrados(): string[] {
  try {
    const guardado: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
    return Array.isArray(guardado) ? (guardado as string[]) : [];
  } catch {
    return [];
  }
}

/** Se muestra hasta que la persona lo cierra en este navegador. */
export function AvisoCerrable({ id, boton = 'Entendido', children }: { id: string; boton?: string; children: ReactNode }) {
  // Cerrado hasta leer el navegador: así no aparece y desaparece.
  const [visible, setVisible] = useState(false);
  useEffect(() => setVisible(!cerrados().includes(id)), [id]);
  if (!visible) return null;

  function cerrar() {
    try {
      localStorage.setItem(CLAVE, JSON.stringify([...cerrados(), id].slice(-100)));
    } catch (error) {
      console.warn('avisos de Remata: no se pudo guardar', error instanceof Error ? error.name : error);
    }
    setVisible(false);
  }

  return (
    <div role="status" className="mt-4 grid gap-3 rounded-2xl bg-remata-surface-ice p-4 text-remata-ink">
      {children}
      <button type="button" onClick={cerrar} className="button-secondary min-h-11 justify-self-start px-5">
        {boton}
      </button>
    </div>
  );
}
