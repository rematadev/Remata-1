'use client';

import { useEffect, useState } from 'react';
import { crearFuenteModeracion, type FuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { crearModeracionMock } from '@/lib/lives/moderadores/mock';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { MisAyudas } from './dirigidas';
import styles from './moderadores.module.css';

/** Entrada de quien ayuda en lives: acepta invitaciones y vuelve a entrar, sin necesitar un enlace. */
export function PantallaAyudar({ userId, nombreUsuario }: { userId: string | null; nombreUsuario: string | null }) {
  const [fuente, setFuente] = useState<FuenteModeracion | null>(null);
  useEffect(() => {
    const cliente = createBrowserSupabaseClient();
    if (cliente && userId) setFuente(crearFuenteModeracion(cliente, userId));
    else if (!cliente && process.env.NODE_ENV !== 'production') setFuente(crearModeracionMock());
  }, [userId]);
  return <main className={styles.pagina}>
    <div className={`${styles.entrada} ${styles.pila}`}>
      <h1>Ayudar en un live</h1>
      {fuente ? <MisAyudas fuente={fuente} enPagina>
        <div className={`${styles.tarjeta} ${styles.pila}`}>
          <p>Todavía no te invitaron a ningún live.</p>
          {nombreUsuario
            ? <p>Pedile al vendedor que te sume con tu nombre de usuario: <b>@{nombreUsuario}</b></p>
            : <p>Pedile al vendedor que te invite desde «Moderadores».</p>}
          <p className={styles.meta}>Cuando te invite, aparece acá sola.</p>
        </div>
      </MisAyudas> : <p role="status">Cargando…</p>}
    </div>
  </main>;
}
