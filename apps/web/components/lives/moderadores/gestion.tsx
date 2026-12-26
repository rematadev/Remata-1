'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { HojaModeracion as Hoja } from './hoja-moderacion';
import { conLimite } from '@/lib/lives/feed/con-limite';
import type { AccionVendedor, Actividad, Gestion, Invitacion, Previa } from '@/lib/lives/moderadores/fuente';
import { crearFuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { crearModeracionMock, VENDEDOR as VENDEDOR_MOCK } from '@/lib/lives/moderadores/mock';
import { AVISO_VENDIDO, elegirParaVolver, enlaceInvitacion, enSegundaPersona, falloModeracion, limpiarUsuario, mensajeModeracion, nombresPermisos, PERMISOS, SIN_PERMISOS, sinMarcarVendido, type Permisos } from '@/lib/lives/moderadores/modelo';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useConsulta } from './use-consulta';
import styles from './moderadores.module.css';

const pri = `${styles.boton} ${styles.pri}`;
const detalle = (permisos: Permisos, conQr: boolean | undefined) =>
  nombresPermisos(conQr === false ? permisos : sinMarcarVendido(permisos)).join(' · ') || 'Sin tareas mientras se cobre con QR';

export function useGestionModeradores(liveId: string | null, userId: string | null, habilitada: boolean) {
  const [fuente, setFuente] = useState<ReturnType<typeof crearFuenteModeracion> | null>(null);
  useEffect(() => {
    if (!habilitada) return;
    const cliente = createBrowserSupabaseClient();
    if (cliente && userId) setFuente(crearFuenteModeracion(cliente, userId));
    else if (!cliente && process.env.NODE_ENV !== 'production') setFuente(crearModeracionMock(true));
  }, [habilitada, userId]);
  const qr = useRef<boolean | undefined>(undefined);
  const leer = useCallback(async () => {
    if (!fuente || !liveId) return null;
    const [dato, activos] = await Promise.all([fuente.gestion(liveId), fuente.pagosActivos()]);
    // Si la consulta falla queda lo último que se supo, o el modo de siempre.
    qr.current = activos ?? qr.current ?? false;
    return { id: liveId, dato, conQr: qr.current };
  }, [fuente, liveId]);
  const { datos, fallo, refrescar } = useConsulta(fuente && liveId ? leer : null);
  useEffect(() => fuente && liveId ? fuente.suscribir(liveId, 'gestion', () => void refrescar()) : undefined, [fuente, liveId, refrescar]);
  const gestionar = async (a: AccionVendedor) => {
    if (!fuente || !liveId) return falloModeracion();
    const r = await conLimite(fuente.gestionar(liveId, a)).catch(() => falloModeracion());
    void refrescar();
    return r;
  };
  const vigentes = datos?.id === liveId ? datos : null;
  return { datos: vigentes?.dato ?? null, conQr: vigentes?.conQr, fallo, refrescar, gestionar };
}

const eventos: Record<string, string> = {
  producto_mostrado: 'mostró un producto.', producto_ocultado: 'dejó de mostrar un producto.', producto_agregado: 'agregó un producto.',
  producto_creado: 'cargó un producto.', producto_precio: 'cambió el precio de un producto.', producto_editado: 'editó un producto.',
  productos_reordenados: 'reordenó la lista.', producto_quitado: 'quitó un producto de la lista.', mensaje_ocultado: 'ocultó un mensaje.',
  producto_vendido: 'marcó vendido un producto.', recompra_permitida: 'dejó que alguien vuelva a comprar un producto.',
};
function actividad(a: Actividad, nombres: Gestion['nombres'], userId: string | null) {
  const persona = (a.moderador_id && nombres[a.moderador_id]) || 'una persona';
  const hecho = hechoActividad(a, persona);
  return a.actor_id === userId ? enSegundaPersona(hecho) : `${nombres[a.actor_id] ?? 'Una persona del live'} ${hecho}`;
}
function hechoActividad(a: Actividad, persona: string) {
  switch (a.accion) {
    case 'moderador_alta': return `empezó a ayudar.`;
    case 'moderador_salida': return `dejó de ayudar.`;
    case 'moderador_baja': return `quitó a ${persona} del equipo.`;
    case 'moderador_permisos': return `cambió los permisos de ${persona}.`;
    case 'invitacion_creada': return a.moderador_id ? `invitó a ${persona}.` : `creó un enlace de invitación.`;
    case 'invitacion_anulada': return `anuló una invitación${a.moderador_id ? ` a ${persona}` : ''}.`;
    case 'invitacion_permisos': return `cambió los permisos de la invitación a ${persona}.`;
    case 'invitacion_rechazada': return `rechazó la invitación.`;
    default: return Object.hasOwn(eventos, a.accion) ? eventos[a.accion]! : 'hizo un cambio en el live.';
  }
}

type Dialogo =
  | { tipo: 'permisos'; nombre: string; permisos: Permisos; usuario: string }
  | { tipo: 'permisos_invitacion'; nombre: string; permisos: Permisos; id: string }
  | { tipo: 'volver'; nombre: string; permisos: Permisos; usuario: string }
  | { tipo: 'quitar'; nombre: string; usuario: string }
  | { tipo: 'anular'; nombre: string; id: string }
  | { tipo: 'compartir'; url: string };

function FormPermisos({ inicial, conQr, conNota, conUsuario, boton, ocupado, guardar }: {
  inicial: Permisos; conQr: boolean | undefined; conNota?: boolean; conUsuario?: boolean; boton: string; ocupado: boolean;
  guardar(p: Permisos, nota: string, usuario: string): void;
}) {
  const [elegidos, setPermisos] = useState(inicial);
  const permisos = conQr === false ? elegidos : sinMarcarVendido(elegidos);
  const [nota, setNota] = useState('');
  const [usuario, setUsuario] = useState('');
  const usuarioRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const primer = useRef<HTMLInputElement>(null);
  const notaRef = useRef<HTMLInputElement>(null);
  const id = useId();
  return <form className={styles.pila} onSubmit={(e) => {
    e.preventDefault();
    if (ocupado) return;
    if (conUsuario && !limpiarUsuario(usuario)) { setError('Escribí el nombre de usuario de la persona.'); usuarioRef.current?.focus(); return; }
    if (!nombresPermisos(permisos).length) { setError(mensajeModeracion('PERMISOS_REQUERIDOS')); primer.current?.focus(); return; }
    if ([...nota].length > 60) { setError(mensajeModeracion('NOTA_INVALIDA')); notaRef.current?.focus(); return; }
    setError(''); guardar(permisos, nota, limpiarUsuario(usuario));
  }}>
    {conUsuario && <><label className={styles.campo}>Nombre de usuario<input ref={usuarioRef} autoComplete="off" autoCapitalize="none" autoCorrect="off"
      spellCheck={false} maxLength={30} value={usuario} onChange={(e) => { setUsuario(e.target.value); setError(''); }}
      aria-describedby={`${id}-usuario ${id}-error`} /></label>
    <p className={styles.meta} id={`${id}-usuario`}>Es el que usa para entrar a Remata.</p></>}
    <fieldset className={`${styles.pila} ${styles.permisos}`} aria-describedby={`${id}-error`}>
      <legend>Permisos para este live</legend>
      {PERMISOS.filter((p) => conQr === false || p.clave !== 'puede_vendido').map((p, i) => <label className={styles.check} key={p.clave}>
        <input ref={i === 0 ? primer : undefined} type="checkbox" checked={permisos[p.clave]} onChange={(e) => {
          const elegido = e.target.checked;
          setPermisos((v) => ({ ...v, [p.clave]: elegido })); setError('');
        }} aria-describedby={`${id}-${p.clave}${p.clave === 'puede_vendido' && permisos.puede_vendido ? ` ${id}-vendido` : ''}`} />
        <span><b>{p.nombre}</b><span className={styles.meta} id={`${id}-${p.clave}`}>{p.detalle}</span></span>
      </label>)}
      {permisos.puede_vendido && <p id={`${id}-vendido`} className={styles.aviso}>{AVISO_VENDIDO}</p>}
    </fieldset>
    {conNota && <><label className={styles.campo}>¿Para quién es? (opcional)<input ref={notaRef} autoComplete="off" maxLength={60} value={nota}
      onChange={(e) => setNota(e.target.value)} aria-describedby={`${id}-nota`} /></label>
    <p className={styles.meta} id={`${id}-nota`}>Solo lo ves vos. Te sirve para saber qué invitación anular.</p></>}
    <p role="status" id={`${id}-error`}>{error}</p>
    <button className={pri} type="submit" disabled={ocupado}>{boton}</button>
  </form>;
}

export function GestionModeradores({ gestion, userId, cerrar, abridor }: {
  gestion: ReturnType<typeof useGestionModeradores>; userId: string | null; cerrar(): void; abridor: HTMLElement | null;
}) {
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [enlace, setEnlace] = useState('');
  const [invitado, setInvitado] = useState('');
  const [conEnlace, setConEnlace] = useState(false);
  const [serie, reiniciar] = useState(0);
  const enCurso = useRef(false);
  const enlaceRef = useRef<HTMLHeadingElement>(null);
  const enlaceVisto = useRef('');
  const cuerpo = useRef<HTMLDivElement>(null);
  const focoAlterno = () => cuerpo.current;
  const [abridorInterno, setAbridorInterno] = useState<HTMLElement | null>(null);
  const abrir = (d: Dialogo) => { setAbridorInterno(document.activeElement instanceof HTMLElement ? document.activeElement : null); setAviso(''); setDialogo(d); };
  const { datos, fallo, conQr } = gestion;
  const activos = datos?.miembros.filter((m) => !m.quitado_en) ?? [];
  const pendientes = datos?.invitaciones ?? [];
  const nombre = (id: string) => datos?.nombres[id] ?? datos?.previos.find((p) => p.usuario_id === id)?.nombre ?? 'Invitado';
  const nombreInv = (i: Invitacion) => i.destinatario_id ? nombre(i.destinatario_id) : i.nota ? `Para ${i.nota}` : 'Invitación por enlace';
  const previos = datos?.previos.filter((p) => !activos.some((m) => m.usuario_id === p.usuario_id) && !pendientes.some((i) => i.destinatario_id === p.usuario_id)) ?? [];

  useEffect(() => { if (enlace) enlaceRef.current?.focus(); }, [enlace]);
  useEffect(() => {
    if (!enlace || !datos) return;
    if (datos.invitaciones.some((i) => i.token === enlace)) enlaceVisto.current = enlace;
    else if (enlaceVisto.current === enlace) setEnlace('');
  }, [datos, enlace]);
  useEffect(() => {
    const reloj = setInterval(() => { if (document.visibilityState === 'visible') void gestion.refrescar(); }, 15_000);
    return () => clearInterval(reloj);
  }, [gestion.refrescar]);

  async function hacer(a: AccionVendedor, exito: string) {
    if (enCurso.current) return false;
    enCurso.current = true; setOcupado(true); setAviso('');
    const r = await gestion.gestionar(a);
    enCurso.current = false; setOcupado(false);
    // El mensaje general le habla a quien ayuda; acá lee el vendedor.
    if (!r.ok) { setAviso(r.codigo === 'MODERADOR_YA_ACTIVO' ? 'Esta persona ya ayuda en este live.' : r.error); return false; }
    if (r.token) setEnlace(r.token);
    if (r.token || a.tipo === 'usuario') reiniciar((i) => i + 1);
    if (a.tipo === 'anular') setEnlace((t) => pendientes.find((i) => i.id === a.id)?.token === t ? '' : t);
    setDialogo(null); setAviso(exito);
    return true;
  }
  async function invitar(nombreUsuario: string, permisos: Permisos) {
    setInvitado('');
    if (await hacer({ tipo: 'usuario', nombreUsuario, permisos }, '')) setInvitado(`Listo. A @${nombreUsuario} le aparece la invitación en Remata.`);
  }
  const volverASumar = (p: Previa) => {
    const quien = p.nombre ?? nombre(p.usuario_id);
    if (elegirParaVolver(p) === 'manual') abrir({ tipo: 'volver', nombre: quien, usuario: p.usuario_id, permisos: SIN_PERMISOS });
    else void hacer({ tipo: 'volver', usuario: p.usuario_id }, `Le mandamos una invitación a ${quien}.`);
  };
  const url = (token: string) => `${window.location.origin}${enlaceInvitacion(token)}`;
  async function copiar(link: string) {
    try { await navigator.clipboard.writeText(link); setAviso('Enlace copiado.'); }
    catch { if (dialogo?.tipo !== 'compartir') abrir({ tipo: 'compartir', url: link }); setAviso('No pudimos copiar automáticamente. Podés seleccionar el enlace.'); }
  }
  async function compartir(token: string) {
    const link = url(token);
    if (!navigator.share) { abrir({ tipo: 'compartir', url: link }); return; }
    try { await navigator.share({ title: 'Invitación para ayudar en un live', url: link }); }
    catch (e) { if (!(e instanceof Error && e.name === 'AbortError')) abrir({ tipo: 'compartir', url: link }); }
  }
  const cierreInterno = () => { if (!enCurso.current) { setDialogo(null); setAviso(''); } };

  return <>
    <Hoja titulo="Moderadores" etiquetaCerrar="Cerrar moderadores" encabezadoFijo onCerrar={() => { if (!enCurso.current && !dialogo) cerrar(); }} abridor={abridor}>
      <div ref={cuerpo} tabIndex={-1} className={styles.secciones}>
        <p role="status">{fallo ? 'No pudimos actualizar los moderadores. Reintentamos solos.' : datos ? dialogo ? '' : aviso : 'Cargando moderadores…'}</p>
        <section className={styles.pila}>
          <header className={styles.encabezado}><h3 className={styles.subtitulo}>Te ayudan ahora</h3><span className={styles.cuenta}>{activos.length}</span></header>
          <ul className={styles.lista}>{activos.map((m) => <li className={`${styles.fila} ${styles.pila}`} key={m.id}>
            <div><b>{nombre(m.usuario_id)}</b><p className={styles.meta}>{detalle(m, conQr)}</p></div>
            <div className={styles.acciones}>
              <button type="button" className={styles.boton} onClick={() => abrir({ tipo: 'permisos', nombre: nombre(m.usuario_id), permisos: m, usuario: m.usuario_id })}>Cambiar permisos<span className="sr-only"> de {nombre(m.usuario_id)}</span></button>
              <button type="button" className={styles.boton} onClick={() => abrir({ tipo: 'quitar', nombre: nombre(m.usuario_id), usuario: m.usuario_id })}>Quitar<span className="sr-only"> a {nombre(m.usuario_id)}</span></button>
            </div>
          </li>)}{datos && !activos.length && <li className={styles.meta}>Todavía no te ayuda nadie.</li>}</ul>
        </section>
        <section className={styles.pila}>
          <h3 className={styles.subtitulo}>Invitaciones pendientes</h3>
          <ul className={styles.lista}>{pendientes.map((i) => <li className={`${styles.fila} ${styles.pila}`} key={i.id}>
            <div><b>{nombreInv(i)}</b><p className={styles.meta}>{detalle(i, conQr)}</p></div>
            {i.destinatario_id && <p className={styles.meta}>Le aparece en Remata. Falta que acepte.</p>}
            <div className={styles.acciones}>
              {i.token && <button type="button" className={styles.boton} onClick={() => i.token && void copiar(url(i.token))}>Copiar enlace<span className="sr-only"> de {nombreInv(i)}</span></button>}
              {i.destinatario_id && <button type="button" className={styles.boton} onClick={() => abrir({ tipo: 'permisos_invitacion', nombre: nombreInv(i), permisos: i, id: i.id })}>Cambiar permisos<span className="sr-only"> de la invitación a {nombreInv(i)}</span></button>}
              <button type="button" className={styles.boton} onClick={() => abrir({ tipo: 'anular', nombre: nombreInv(i), id: i.id })}>Anular<span className="sr-only"> invitación: {nombreInv(i)}</span></button>
            </div>
          </li>)}{datos && !pendientes.length && <li className={styles.meta}>No hay invitaciones pendientes.</li>}</ul>
        </section>
        <section className={styles.pila}>
          <h3 className={styles.subtitulo}>Invitar</h3><p className={styles.meta}>La invitación le aparece en Remata. No hace falta mandarle nada.</p>
          <FormPermisos key={`usuario-${serie}`} inicial={SIN_PERMISOS} conQr={conQr} conUsuario boton="Mandar invitación" ocupado={ocupado}
            guardar={(permisos, _nota, usuario) => void invitar(usuario, permisos)} />
          {/* El aviso general queda arriba, fuera de la vista desde este formulario. */}
          <p role="status">{dialogo ? '' : invitado || aviso}</p>
          <button type="button" className={styles.boton} aria-expanded={conEnlace} onClick={() => setConEnlace((v) => !v)}>Invitar con un enlace</button>
          {conEnlace && <FormPermisos key={serie} inicial={SIN_PERMISOS} conQr={conQr} conNota boton="Crear enlace" ocupado={ocupado} guardar={(permisos, nota) => void hacer({ tipo: 'crear', permisos, nota }, '')} />}
          {conEnlace && enlace && <div className={`${styles.aviso} ${styles.pila}`}><h3 ref={enlaceRef} tabIndex={-1} className={styles.subtitulo}>Enlace listo</h3>
            <p>Sirve para una sola persona y solo para este live.</p>
            <div className={styles.acciones}>
              <button type="button" className={pri} onClick={() => void compartir(enlace)}>Compartir</button>
              <button type="button" className={styles.boton} onClick={() => void copiar(url(enlace))}>Copiar</button>
            </div>
          </div>}
        </section>
        <section className={styles.pila}>
          <h3 className={styles.subtitulo}>Ya te ayudaron</h3><p className={styles.meta}>Al volver a sumar a alguien, la invitación le aparece en Remata. Conserva los permisos de la última vez{conQr === false ? ', salvo Marcar vendido' : ''}.</p>
          <ul className={styles.lista}>{previos.map((p) => <li className={`${styles.fila} ${styles.encabezado}`} key={p.usuario_id}>
            <div><b>{p.nombre ?? nombre(p.usuario_id)}</b><p className={styles.meta}>{detalle(p, conQr)}</p></div>
            <button type="button" className={styles.boton} disabled={ocupado} onClick={() => volverASumar(p)}>Volver a sumar<span className="sr-only"> a {p.nombre ?? nombre(p.usuario_id)}</span></button>
          </li>)}{datos && !previos.length && <li className={styles.meta}>No hay personas para volver a sumar.</li>}</ul>
        </section>
        <section className={styles.pila}>
          <h3 className={styles.subtitulo}>Actividad reciente</h3>
          <ul className={styles.lista}>{datos?.actividad.map((a) => <li key={a.id}>{actividad(a, datos.nombres, userId ?? VENDEDOR_MOCK)}</li>)}
            {datos && !datos.actividad.length && <li className={styles.meta}>Todavía no hubo actividad.</li>}
          </ul>
        </section>
      </div>
    </Hoja>
    {dialogo?.tipo === 'compartir' && <Hoja titulo="Compartir invitación" etiquetaCerrar="Cerrar" onCerrar={cierreInterno} abridor={abridorInterno} alternativa={focoAlterno}>
      <p>Sirve para una sola persona y solo para este live.</p>
      <label className={styles.campo}>Enlace de invitación<input readOnly value={dialogo.url} onFocus={(e) => e.target.select()} /></label>
      <div className={styles.acciones}><button type="button" className={pri} onClick={() => void copiar(dialogo.url)}>Copiar enlace</button>
        <a className={styles.boton} href={dialogo.url} target="_blank" rel="noreferrer noopener">Abrir invitación</a></div>
      <p role="status">{aviso}</p>
    </Hoja>}
    {dialogo && dialogo.tipo !== 'compartir' && <Hoja titulo={dialogo.tipo === 'quitar' ? `¿Quitar a ${dialogo.nombre}?` : dialogo.tipo === 'anular' ? '¿Anular la invitación?' : dialogo.tipo === 'volver' ? 'Volver a sumar' : 'Cambiar permisos'}
      etiquetaCerrar="Cerrar" onCerrar={cierreInterno} abridor={abridorInterno} alternativa={focoAlterno}>
      {dialogo.tipo === 'quitar' ? <p>{dialogo.nombre} va a dejar de ayudar en este live.</p>
        : dialogo.tipo === 'anular' ? <p>Ya no se va a poder aceptar la invitación «{dialogo.nombre}».</p> : <p>{dialogo.nombre}</p>}
      <p role="status">{aviso}</p>
      {'permisos' in dialogo && <FormPermisos inicial={dialogo.permisos} conQr={conQr} boton={dialogo.tipo === 'volver' ? 'Mandar invitación' : 'Guardar permisos'} ocupado={ocupado}
        guardar={(permisos) => void hacer({ ...dialogo, permisos }, dialogo.tipo === 'volver' ? `Le mandamos una invitación a ${dialogo.nombre}.` : 'Permisos guardados.')} />}
      {(dialogo.tipo === 'quitar' || dialogo.tipo === 'anular') && <>
        <button type="button" className={pri} disabled={ocupado} onClick={() => void hacer(dialogo, dialogo.tipo === 'quitar' ? `${dialogo.nombre} ya no ayuda en el live.` : 'Invitación anulada.')}>
          {dialogo.tipo === 'quitar' ? 'Quitar' : 'Anular invitación'}
        </button>
        <button type="button" className={styles.boton} disabled={ocupado} onClick={cierreInterno}>Volver</button>
      </>}
    </Hoja>}
  </>;
}
