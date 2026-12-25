'use client';

import { useCallback, useEffect, useState } from 'react';
import { HojaModeracion as Hoja } from './hoja-moderacion';
import { conLimite } from '@/lib/lives/feed/con-limite';
import type { Dirigida, FuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { falloModeracion, nombresPermisos, rutaModerador } from '@/lib/lives/moderadores/modelo';
import { useConsulta } from './use-consulta';
import styles from './moderadores.module.css';

const pri = `${styles.boton} ${styles.pri}`;
export function InvitacionesDirigidas({ fuente }: { fuente: FuenteModeracion }) {
  const leer = useCallback(() => fuente.dirigidas(), [fuente]);
  const { datos, fallo, refrescar } = useConsulta(leer);
  const [rechazo, setRechazo] = useState<Dirigida | null>(null);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');

  async function resolver(i: Dirigida, aceptar: boolean) {
    if (ocupada) return;
    setOcupada(i.invitacion_id); setAviso('');
    if (aceptar) {
      const r = await conLimite(fuente.aceptar({ id: i.invitacion_id })).catch(() => falloModeracion());
      if (r.ok) { window.location.assign(rutaModerador(r.live_id)); return; }
      setAviso(r.error);
    } else {
      const r = await conLimite(fuente.rechazar(i.invitacion_id)).catch(() => falloModeracion());
      if (r.ok) { setRechazo(null); setAviso('Rechazaste la invitación.'); }
      else setAviso(r.error);
    }
    setOcupada(null);
    void refrescar();
  }

  if (!datos?.length && !aviso && !fallo) return null;
  return <aside className={styles.dirigidas} aria-label="Invitaciones para ayudar">
    {datos?.map((i) => <article className={`${styles.tarjeta} ${styles.pila}`} key={i.invitacion_id}>
      <div><h2 className={styles.subtitulo}>{i.vendedor_nombre ?? 'El vendedor'} te invitó a ayudar</h2>
        <p>{i.live_titulo}</p><p className={styles.meta}>{nombresPermisos(i).join(' · ')}</p></div>
      <div className={styles.acciones}>
        <button type="button" className={pri} disabled={ocupada !== null} onClick={() => void resolver(i, true)}>Aceptar y entrar</button>
        <button type="button" className={styles.boton} disabled={ocupada !== null} onClick={() => { setAviso(''); setRechazo(i); }}>Rechazar</button>
      </div>
    </article>)}
    {(aviso || fallo) && !rechazo && <p className={styles.aviso} role="status">{aviso || 'No pudimos revisar tus invitaciones.'}</p>}
    {rechazo && <Hoja titulo="¿Rechazar la invitación?" etiquetaCerrar="Cerrar" onCerrar={() => { if (!ocupada) setRechazo(null); }}>
      <p>La invitación para ayudar en «{rechazo.live_titulo}» va a dejar de aparecer.</p>
      <p role="status">{aviso}</p>
      <button type="button" className={pri} disabled={ocupada !== null} onClick={() => void resolver(rechazo, false)}>Rechazar invitación</button>
      <button type="button" className={styles.boton} disabled={ocupada !== null} onClick={() => setRechazo(null)}>Volver</button>
    </Hoja>}
  </aside>;
}

export function useCompraModeracion(fuente: FuenteModeracion | null, id: string | undefined) {
  const leer = useCallback(async () => fuente && id ? { id, modera: await fuente.moderando(id) } : null, [fuente, id]);
  const { datos, refrescar } = useConsulta(fuente && id ? leer : null);
  useEffect(() => fuente && id ? fuente.suscribir(id, 'membresia', () => void refrescar()) : undefined, [fuente, id, refrescar]);
  return datos?.id === id && datos?.modera === true;
}
