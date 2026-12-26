'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccesoEstudio } from '@/lib/lives/estudio/acceso';
import type { InvitacionPublica } from '@/lib/lives/moderadores/fuente';
import { aceptarInvitacionLive, verInvitacionLive } from '@/lib/lives/moderadores/invitacion-actions';
import { CASOS_INVITACION_MOCK, crearModeracionMock } from '@/lib/lives/moderadores/mock';
import { estadoInvitacion, falloModeracion, PERMISOS, retornoInvitacion, rutaModerador, TOKEN, TOKEN_SESION, tokenDeFragmento } from '@/lib/lives/moderadores/modelo';
import { leerPagosActivos } from '@/lib/lives/pagos-activos';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { usePagosActivos } from './use-pagos-activos';
import styles from './moderadores.module.css';

const pri = `${styles.boton} ${styles.pri}`;
const volver = <a className={pri} href="/lives">Volver a Lives</a>;

export function InvitacionPorEnlace({ acceso, mock }: { acceso: AccesoEstudio['tipo']; mock: boolean }) {
  const [token, setToken] = useState<string | null | undefined>();
  const [datos, setDatos] = useState<InvitacionPublica | null>(null);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [ahoraNo, setAhoraNo] = useState(false);
  const [sesionMock, setSesionMock] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);
  const tokenActual = useRef<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const leerQr = useCallback(async () => {
    if (mock) return crearModeracionMock().pagosActivos();
    const cliente = createBrowserSupabaseClient();
    return cliente ? leerPagosActivos(cliente as unknown as Parameters<typeof leerPagosActivos>[0]) : null;
  }, [mock]);
  const [conQr] = usePagosActivos(datos ? leerQr : null, datos);

  useEffect(() => {
    function leerFragmento() {
      const fragmento = window.location.hash;
      let id = tokenDeFragmento(fragmento);
      if (fragmento) window.history.replaceState(window.history.state, '', window.location.pathname);
      try {
        if (fragmento) {
          if (id) sessionStorage.setItem(TOKEN_SESION, id);
          else sessionStorage.removeItem(TOKEN_SESION);
        } else {
          const recordado = sessionStorage.getItem(TOKEN_SESION);
          if (recordado && TOKEN.test(recordado)) id = recordado;
        }
      } catch {
        if (!fragmento) id = tokenActual.current;
      }
      if (id !== tokenActual.current) {
        tokenActual.current = id;
        ocupado.current = false;
        setDatos(null); setCodigo(''); setError(''); setAhoraNo(false); setSesionMock(false); setEnviando(false);
      }
      setToken(id);
    }
    leerFragmento();
    window.addEventListener('hashchange', leerFragmento);
    return () => window.removeEventListener('hashchange', leerFragmento);
  }, []);

  useEffect(() => {
    if (!token) return;
    let vigente = true;
    const leer = async () => {
      const r = await (mock ? crearModeracionMock().ver(token) : verInvitacionLive(token)).catch(() => falloModeracion());
      if (!vigente || tokenActual.current !== token) return;
      if (r.ok) { setDatos(r); setError(''); setCodigo(''); }
      else { setCodigo(r.codigo); setError(r.error); }
    };
    const volver = () => { if (document.visibilityState === 'visible') void leer(); };
    void leer();
    document.addEventListener('visibilitychange', volver);
    return () => { vigente = false; document.removeEventListener('visibilitychange', volver); };
  }, [mock, token]);

  async function aceptar() {
    if (!token || ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    const r = await (mock ? crearModeracionMock().aceptar({ token }) : aceptarInvitacionLive(token)).catch(() => falloModeracion());
    if (tokenActual.current !== token) return;
    if (r.ok) {
      try { sessionStorage.removeItem(TOKEN_SESION); } catch { /* El enlace ya quedó usado en la base. */ }
      window.location.assign(rutaModerador(r.live_id));
      return;
    }
    ocupado.current = false;
    setEnviando(false);
    setCodigo(r.codigo);
    setError(r.error);
    titulo.current?.focus();
  }

  const vendedor = datos?.vendedor_nombre || 'El vendedor';
  const nombre = vendedor.split(' ')[0];
  const estado = datos ? estadoInvitacion(datos) : null;
  const pedirIngreso = acceso === 'sin_sesion' || codigo === 'SIN_SESION' || (mock && token === CASOS_INVITACION_MOCK.ingresar && !sesionMock);
  const pedirVerificar = acceso === 'sin_celular' || acceso === 'sin_perfil' || codigo === 'NO_VERIFICADO' || (mock && token === CASOS_INVITACION_MOCK.verificar);
  let encabezado = 'Invitación para ayudar';
  let detalle = '';
  let acciones = volver;
  let permisos = false;
  const ahora = <button className={styles.boton} type="button" onClick={() => setAhoraNo(true)}>Ahora no</button>;

  if (token === undefined || (token && !datos && !codigo)) detalle = 'Buscando la invitación…';
  else if (!token || codigo === 'INVITACION_NO_ENCONTRADA') { encabezado = 'No encontramos esta invitación'; detalle = 'Revisá el enlace o pedile uno nuevo al vendedor.'; }
  else if (!datos) { encabezado = 'No pudimos abrir la invitación'; detalle = error; }
  else if (estado === 'usada' || codigo === 'INVITACION_USADA') {
    encabezado = 'Este enlace ya se usó'; detalle = `Cada enlace sirve para una sola persona. Si todavía necesitás entrar, pedile a ${nombre} otro enlace.`;
  } else if (estado === 'anulada' || codigo === 'INVITACION_ANULADA' || codigo === 'INVITACION_RECHAZADA') {
    encabezado = `${nombre} anuló este enlace`; detalle = `Ya no se puede aceptar. Si todavía te necesita, pedile a ${nombre} otra invitación.`;
  } else if (estado === 'terminada' || codigo === 'INVITACION_CADUCADA') {
    encabezado = 'Este live terminó'; detalle = `La invitación ya no sirve. Podés pedirle a ${nombre} que te sume al próximo live.`;
  } else if (ahoraNo) {
    encabezado = 'No aceptaste la invitación'; detalle = 'Podés volver a abrir el enlace si cambiás de idea y el live sigue disponible.';
    acciones = <><button className={pri} type="button" onClick={() => setAhoraNo(false)}>Volver a la invitación</button><a className={styles.boton} href="/lives">Ir a Lives</a></>;
  } else if (pedirIngreso) {
    encabezado = 'Iniciá sesión para ayudar'; detalle = `${vendedor} te invitó a ayudar. Iniciá sesión y volvé a esta invitación.`; permisos = true;
    acciones = <>{mock ? <button type="button" className={pri} onClick={() => setSesionMock(true)}>Iniciar sesión de muestra</button>
      : <a className={pri} href={retornoInvitacion('/auth')} rel="noreferrer">Iniciar sesión</a>}{ahora}</>;
  } else if (pedirVerificar) {
    encabezado = 'Verificá tu celular'; detalle = `${vendedor} te invitó a ayudar. Verificá tu celular para poder aceptar.`; permisos = true;
    acciones = <>{!mock && <a className={pri} href={retornoInvitacion(acceso === 'sin_perfil' ? '/auth/completar-perfil' : '/auth/celular')} rel="noreferrer">{acceso === 'sin_perfil' ? 'Completar perfil' : 'Verificar celular'}</a>}{ahora}</>;
  } else if (codigo === 'MODERADOR_CON_RESERVA' || codigo === 'MODERADOR_YA_ACTIVO' || codigo === 'MODERADOR_ES_VENDEDOR' || codigo === 'INVITACION_ANTERIOR_A_BAJA') {
    encabezado = error;
    if (codigo === 'MODERADOR_CON_RESERVA') detalle = 'Resolvé la reserva antes de volver a intentar.';
  } else if (acceso === 'restringida' || acceso === 'error' || codigo === 'CUENTA_RESTRINGIDA') {
    encabezado = 'No podés aceptar la invitación'; detalle = acceso === 'restringida' ? 'Tu cuenta está suspendida.' : error || 'No pudimos revisar tu cuenta. Probá de nuevo.';
  } else {
    encabezado = `${nombre} te invitó a ayudar`; detalle = `Vas a ayudar a ${vendedor} en este live.`; permisos = true;
    acciones = <><button className={pri} type="button" disabled={enviando} onClick={() => void aceptar()}>{enviando ? 'Aceptando…' : 'Aceptar y entrar'}</button>{ahora}</>;
  }

  return <main className={`${styles.pagina} ${styles.entrada}`}>
    <article className={`${styles.tarjeta} ${styles.pila}`}>
      <header className={styles.pila}>
        <p className="eyebrow">Invitación para ayudar</p>
        <h1 ref={titulo} tabIndex={-1}>{encabezado}</h1>
        {datos && <p className={styles.meta}>{datos.live_titulo}</p>}
      </header>
      <p role="status">{detalle}</p>
      {permisos && datos && (conQr === false || datos.puede_chat || datos.puede_productos) && <section className={styles.pila}>
        <h2 className={styles.subtitulo}>Qué vas a poder hacer</h2>
        <ul className={styles.lista}>{PERMISOS.filter((p) => datos[p.clave] && (conQr === false || p.clave !== 'puede_vendido')).map((p) => <li key={p.clave}>
          <b>{p.nombre}</b><p className={styles.meta}>{p.detalle}</p>
        </li>)}</ul>
        {datos.live_estado === 'preparando' && <p className={styles.meta}>El live todavía no empezó.</p>}
      </section>}
      {datos && codigo === 'SIN_RESPUESTA' && <p role="status">{error}</p>}
      <div className={styles.acciones}>{acciones}</div>
    </article>
  </main>;
}
