'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { HojaModeracion as Hoja } from './hoja-moderacion';
import { conLimite } from '@/lib/lives/feed/con-limite';
import type { Dirigida, FuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { falloModeracion, nombresPermisos, rutaModerador, sinMarcarVendido, type Permisos } from '@/lib/lives/moderadores/modelo';
import { useConsulta } from './use-consulta';
import { usePagosActivos } from './use-pagos-activos';
import styles from './moderadores.module.css';

const pri = `${styles.boton} ${styles.pri}`;
const RELECTURA_MS = 5_000;

/** Las invitaciones para aceptar y los lives donde la persona ya ayuda. `children` es lo que se ve si no hay nada. */
export function MisAyudas({ fuente, enPagina, children }: { fuente: FuenteModeracion; enPagina?: boolean; children?: React.ReactNode }) {
  const leer = useCallback(() => fuente.misAyudas(), [fuente]);
  const { datos, fallo, refrescar } = useConsulta(leer);
  const leerQr = useCallback(() => fuente.pagosActivos(), [fuente]);
  const [conQr] = usePagosActivos(leerQr, datos);
  const permisos = (p: Permisos) => nombresPermisos(conQr === false ? p : sinMarcarVendido(p)).join(' · ');
  const [rechazo, setRechazo] = useState<Dirigida | null>(null);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    const reloj = setInterval(() => { if (document.visibilityState === 'visible') void refrescar(); }, RELECTURA_MS);
    return () => clearInterval(reloj);
  }, [refrescar]);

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

  const nada = datos && !datos.invitaciones.length && !datos.ayudando.length;
  if (!children && (!datos || nada) && !aviso && !fallo) return null;
  return <section className={enPagina ? styles.pila : styles.dirigidas} aria-label="Invitaciones para ayudar">
    {!datos && !fallo && <p role="status">Cargando…</p>}
    {datos?.ayudando.map((a) => <article className={`${styles.tarjeta} ${styles.encabezado}`} key={a.live_id}>
      <div className={styles.ayudando}><h2 className={styles.subtitulo}>Estás ayudando en «{a.live_titulo}»</h2>
        <p className={styles.meta}>{[a.vendedor_nombre ?? 'El vendedor', permisos(a)].filter(Boolean).join(' · ')}</p></div>
      <Link className={pri} href={rutaModerador(a.live_id)}>Entrar a ayudar<span className="sr-only"> en {a.live_titulo}</span></Link>
    </article>)}
    {datos?.invitaciones.map((i) => <article className={`${styles.tarjeta} ${styles.pila}`} key={i.invitacion_id}>
      <div><h2 className={styles.subtitulo}>{i.vendedor_nombre ?? 'El vendedor'} te invitó a ayudar</h2>
        <p>{i.live_titulo}</p><p className={styles.meta}>{permisos(i)}</p></div>
      <div className={styles.acciones}>
        <button type="button" className={pri} disabled={ocupada !== null} onClick={() => void resolver(i, true)}>Aceptar y entrar</button>
        <button type="button" className={styles.boton} disabled={ocupada !== null} onClick={() => { setAviso(''); setRechazo(i); }}>Rechazar</button>
      </div>
    </article>)}
    {nada && children}
    {(aviso || fallo) && !rechazo && <p className={styles.aviso} role="status">{aviso || 'No pudimos revisar tus invitaciones. Reintentamos solos.'}</p>}
    {rechazo && <Hoja titulo="¿Rechazar la invitación?" etiquetaCerrar="Cerrar" onCerrar={() => { if (!ocupada) setRechazo(null); }}>
      <p>La invitación para ayudar en «{rechazo.live_titulo}» va a dejar de aparecer.</p>
      <p role="status">{aviso}</p>
      <button type="button" className={pri} disabled={ocupada !== null} onClick={() => void resolver(rechazo, false)}>Rechazar invitación</button>
      <button type="button" className={styles.boton} disabled={ocupada !== null} onClick={() => setRechazo(null)}>Volver</button>
    </Hoja>}
  </section>;
}

export function useCompraModeracion(fuente: FuenteModeracion | null, id: string | undefined) {
  const leer = useCallback(async () => fuente && id ? { id, modera: await fuente.moderando(id) } : null, [fuente, id]);
  const { datos, refrescar } = useConsulta(fuente && id ? leer : null);
  useEffect(() => fuente && id ? fuente.suscribir(id, 'membresia', () => void refrescar()) : undefined, [fuente, id, refrescar]);
  return datos?.id === id && datos?.modera === true;
}
