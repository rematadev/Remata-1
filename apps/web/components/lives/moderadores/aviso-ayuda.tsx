'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { MisAyudas } from '@/lib/lives/moderadores/fuente';
import { RUTA_AYUDAR, rutaModerador } from '@/lib/lives/moderadores/modelo';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

const RELECTURA_MS = 10_000;

/** Franja bajo la barra de Remata: avisa que hay una invitación o lleva de vuelta al live donde se ayuda. */
export function AvisoAyuda({ userId }: { userId: string }) {
  const ruta = usePathname();
  // Dentro de Lives ya lo muestra cada pantalla.
  const oculta = ruta === '/lives' || (ruta.startsWith('/lives/') && ruta !== '/lives/estudio');
  const [ayudas, setAyudas] = useState<MisAyudas | null>(null);

  useEffect(() => {
    if (oculta) return;
    const cliente = createBrowserSupabaseClient();
    if (!cliente) return;
    let vigente = true;
    async function leer() {
      if (!cliente || document.visibilityState !== 'visible') return;
      try {
        // Se carga aparte: la barra está en todas las páginas y casi nadie tiene invitaciones.
        const { crearFuenteModeracion } = await import('@/lib/lives/moderadores/fuente');
        const datos = await crearFuenteModeracion(cliente, userId).misAyudas();
        if (vigente) setAyudas(datos);
      } catch { /* Es un aviso: si falla queda lo último leído y se reintenta solo. */ }
    }
    void leer();
    const reloj = setInterval(() => void leer(), RELECTURA_MS);
    const volver = () => void leer();
    document.addEventListener('visibilitychange', volver);
    return () => { vigente = false; clearInterval(reloj); document.removeEventListener('visibilitychange', volver); };
  }, [oculta, ruta, userId]);

  const invitacion = ayudas?.invitaciones[0];
  const ayudando = ayudas?.ayudando[0];
  if (oculta || (!invitacion && !ayudando)) return null;
  const varias = (ayudas?.invitaciones.length ?? 0) + (ayudas?.ayudando.length ?? 0) > 1;
  return (
    <div role="status" className="border-t border-remata-stone/10 bg-remata-ink text-white">
      <div className="container-shell flex min-h-12 items-center justify-between gap-3 py-1">
        <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
          {invitacion
            ? `${invitacion.vendedor_nombre ?? 'Un vendedor'} te invitó a ayudar en su live.`
            : `Estás ayudando en «${ayudando?.live_titulo}».`}
        </p>
        <Link
          href={ayudando && !varias ? rutaModerador(ayudando.live_id) : RUTA_AYUDAR}
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-white px-4 text-sm font-semibold text-remata-ink"
        >
          {invitacion ? 'Ver invitación' : 'Entrar'}
        </Link>
      </div>
    </div>
  );
}
