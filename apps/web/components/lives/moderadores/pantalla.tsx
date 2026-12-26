'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { AvisosReservas } from '@/components/lives/avisos-reservas';
import { EscribirChat } from '@/components/lives/estudio/escribir-chat';
import { MisAyudas } from './dirigidas';
import { HojaModeracion as Hoja } from './hoja-moderacion';
import { Video } from '@/components/lives/feed/video';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import type { AvisoVisible } from '@/lib/lives/avisos-reservas';
import type { AccesoEstudio } from '@/lib/lives/estudio/acceso';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { crearReproductor } from '@/lib/lives/feed/reproductor';
import { crearFuenteModeracion, type Ayuda, type FuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { crearModeracionMock } from '@/lib/lives/moderadores/mock';
import { estadoModerador, falloModeracion, nombresPermisos, UUID } from '@/lib/lives/moderadores/modelo';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { ProductosModerador } from './productos';
import { PagosModerador } from './pagos';
import { useConsulta } from './use-consulta';
import { usePagosActivos } from './use-pagos-activos';
import { MensajeChat } from '../mensaje-chat';
import styles from './moderadores.module.css';

const pri = `${styles.boton} ${styles.pri}`;
export function PantallaModerador({ liveId, acceso, userId, mock = false, inicial = null }: {
  liveId: string; acceso: AccesoEstudio['tipo']; userId: string | null; mock?: boolean; inicial?: Ayuda | null;
}) {
  const [fuente, setFuente] = useState<FuenteModeracion | null>(null);
  useEffect(() => {
    if (acceso !== 'listo') return;
    const cliente = createBrowserSupabaseClient();
    if (cliente && userId) setFuente(crearFuenteModeracion(cliente, userId));
    else if (mock && process.env.NODE_ENV !== 'production') setFuente(crearModeracionMock());
  }, [acceso, mock, userId]);
  if (acceso !== 'listo') {
    // El retorno de Auth pasa por una ruta del live admitida por su lista exacta.
    const destino = UUID.test(liveId) ? `/lives/${liveId}?moderador=1` : '/lives';
    const entrar = { sin_sesion: ['Iniciá sesión para ayudar.', '/auth', 'Iniciar sesión'],
      sin_celular: ['Verificá tu celular para ayudar.', '/auth/celular', 'Verificar celular'],
      sin_perfil: ['Completá tu perfil para ayudar.', '/auth/completar-perfil', 'Completar perfil'] } as const;
    const accion = acceso in entrar ? entrar[acceso as keyof typeof entrar] : null;
    return <Final titulo="Ayuda en el live" texto={accion?.[0] ?? (acceso === 'restringida' ? 'Tu cuenta está suspendida.' : 'No pudimos revisar tu acceso. Probá de nuevo.')}>
      {accion && <a className={pri} href={buildAuthPath(accion[1], destino)}>{accion[2]}</a>}
    </Final>;
  }
  return <Sala liveId={liveId} inicial={inicial} fuente={fuente} mock={mock} />;
}

/** Con `fuente` sigue atenta: si el vendedor invita a otro live, aparece acá sin recargar. */
function Final({ titulo, texto, children, foco, fuente }: {
  titulo: string; texto: string; children?: React.ReactNode; foco?: boolean; fuente?: FuenteModeracion | null;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (foco) ref.current?.focus(); }, [foco]);
  return <main className={`${styles.pagina} ${styles.entrada} ${styles.pila}`}>
    {fuente && <MisAyudas fuente={fuente} enPagina />}
    <section className={`${styles.tarjeta} ${styles.pila}`}>
      <h1 ref={ref} tabIndex={-1}>{titulo}</h1><p role="status">{texto}</p>
      <div className={styles.acciones}>{children}<a className={children ? styles.boton : pri} href="/lives">Volver a Lives</a></div>
    </section>
  </main>;
}

function Sala({ liveId, inicial, fuente, mock }: { liveId: string; inicial: Ayuda | null; fuente: FuenteModeracion | null; mock: boolean }) {
  const leer = useCallback(() => fuente!.ayuda(liveId), [fuente, liveId]);
  const { datos, fallo, refrescar } = useConsulta(fuente ? leer : null, inicial);
  const leerQr = useCallback(() => fuente!.pagosActivos(), [fuente]);
  const [conQr, marcarConQr] = usePagosActivos(fuente ? leerQr : null, datos);
  const qr = useRef(conQr);
  qr.current = conQr;
  const [dialogo, setDialogo] = useState(false);
  // Lo que se pidió tocando un aviso, hasta que la sección que corresponde lo abre.
  const [pedido, setPedido] = useState<{ reserva: string } | 'lista' | null>(null);
  const [salio, setSalio] = useState(false);
  const [sonido, setSonido] = useState(false);
  const [aviso, setAviso] = useState('');
  const [productosDenegados, setProductosDenegados] = useState(false);
  const [pagosDenegados, setPagosDenegados] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const chat = useRef<HTMLUListElement>(null);
  const seguir = useRef(true);
  const anterior = useRef<ReturnType<typeof nombresPermisos> | null>(null);
  const chatTeniaFoco = useRef(false);
  const { live, miembro, mensajes } = datos ?? { live: null, miembro: null, mensajes: [] };
  const estado = estadoModerador(live?.estado ?? null, miembro);
  const puedeChat = estado === 'en_vivo' && miembro?.puede_chat && !fallo;
  const tieneProductos = (estado === 'en_vivo' || estado === 'espera') && miembro?.puede_productos;
  // Mientras no se sabe si hay QR no se ofrece: no tiene que aparecer y desaparecer.
  const tienePagos = (estado === 'en_vivo' || estado === 'espera') && miembro?.puede_vendido && conQr === false;
  const sinTareas = (estado === 'en_vivo' || estado === 'espera') && conQr && miembro?.puede_vendido && !miembro.puede_chat && !miembro.puede_productos;
  const pagoAutomatico = useCallback((mensaje: string) => {
    marcarConQr();
    setAviso(mensaje);
  }, [marcarConQr]);
  const focoSala = useCallback(() => encabezado.current, []);
  const pagosPerdidos = useCallback(() => {
    setPagosDenegados(true);
    setAviso('Ya no tenés permiso para: Marcar vendido.');
    void refrescar();
  }, [refrescar]);
  const productosPerdidos = useCallback(() => {
    setProductosDenegados(true);
    setAviso('Ya no tenés permiso para: Productos.');
    void refrescar();
  }, [refrescar]);
  useEffect(() => { if (!tieneProductos) setProductosDenegados(false); }, [tieneProductos]);
  useEffect(() => { if (!tienePagos) setPagosDenegados(false); }, [tienePagos]);
  const ultimo = mensajes.at(-1)?.id;

  useEffect(() => {
    if (!fuente) return;
    const salir = fuente.suscribir(liveId, 'ayuda', () => void refrescar());
    // Respaldo mientras el navegador se reconecta a Realtime.
    const reloj = setInterval(() => { if (document.visibilityState === 'visible') void refrescar(); }, 15_000);
    return () => { salir(); clearInterval(reloj); };
  }, [fuente, liveId, refrescar]);
  useEffect(() => {
    if (!miembro || miembro.quitado_en) return;
    const nuevos = nombresPermisos(miembro);
    const previo = anterior.current;
    anterior.current = nuevos;
    if (previo && previo.join() !== nuevos.join()) {
      const perdidos = previo.filter((p) => !nuevos.includes(p));
      // Con QR ese permiso no existe para quien ayuda: no se avisa su cambio.
      const cambios = [...perdidos, ...nuevos.filter((p) => !previo.includes(p))];
      if (qr.current && cambios.every((p) => p === 'Marcar vendido')) return;
      const visibles = perdidos.filter((p) => !qr.current || p !== 'Marcar vendido');
      setAviso(visibles.length ? `Ya no tenés permiso para: ${visibles.join(', ')}.` : 'El vendedor cambió tus permisos.');
    }
  }, [miembro]);
  useEffect(() => { if (!puedeChat && chatTeniaFoco.current) encabezado.current?.focus(); }, [puedeChat]);
  useEffect(() => { if (chat.current && seguir.current) chat.current.scrollTop = chat.current.scrollHeight; }, [ultimo]);

  async function dejar() {
    if (!fuente || enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    setAviso('');
    const r = await conLimite(fuente.salir(liveId)).catch(() => falloModeracion());
    enCurso.current = false;
    setOcupado(false);
    if (r.ok) { setSalio(true); setDialogo(false); } else { setAviso(r.error); void refrescar(); }
  }

  const atendido = useCallback(() => setPedido(null), []);

  if (salio) return <Final titulo="Dejaste de ayudar" texto="Saliste del live." foco fuente={fuente} />;
  if (estado === 'baja') return <Final titulo="Ya no estás ayudando en este live" texto="El vendedor te quitó del equipo. Podés volver a ver otros lives." foco fuente={fuente} />;
  if (estado === 'final') return <Final titulo="Este live terminó" texto="Ya no hay nada más para moderar. Gracias por ayudar." foco fuente={fuente} />;
  if (!datos && !fallo) return <main className={styles.pagina}><p role="status">Revisando tu acceso…</p></main>;
  if (!live || !miembro) return <Final titulo="Ayuda en el live" texto={fallo ? 'No pudimos revisar tu acceso.' : 'No tenés acceso como moderador a este live.'} fuente={fuente} />;

  const vendedor = live.vendedor;
  function accionAviso(a: AvisoVisible) {
    const pago = a.tipo === 'compra' || a.tipo === 'pago';
    if (pago ? !tienePagos || pagosDenegados : !tieneProductos || productosDenegados) return null;
    return { texto: pago ? 'Registrar el pago' : 'Ver la lista', ir: () => {
      if (!ocupado) setDialogo(false);
      setPedido(pago ? { reserva: a.reserva_id } : 'lista');
    } };
  }
  return <main className={`${styles.pagina} ${styles.vista}`}>
    {!mock && <AvisosReservas columna="live_id" id={liveId} accion={accionAviso} comoConfirmar={tienePagos && !pagosDenegados
      ? `Si la plata llegó a ${vendedor.split(' ')[0]}, registrá el pago.` : `Falta que ${vendedor.split(' ')[0]} lo confirme.`} />}
    <section className={styles.escenario} aria-label={`Video de ${vendedor}`}>
      {live.estado === 'en_vivo' && (mock ? (live.poster && <img src={live.poster} alt="" />)
        : <Video url={live.playback} silenciado={!sonido} crearReproductor={crearReproductor} onSonidoBloqueado={() => setSonido(false)} />)}
      <div className={styles.encabezado}>
        <span className={styles.estado} role="status">{estado === 'espera' ? 'En preparación' : 'En vivo'}</span>
        <div className={styles.acciones}>
          {!mock && estado === 'en_vivo' && <button className={styles.boton} type="button" aria-label={sonido ? 'Silenciar' : 'Activar sonido'} onClick={() => setSonido(!sonido)}>
            {sonido ? <Volume2 aria-hidden="true" size={20} /> : <VolumeX aria-hidden="true" size={20} />}
          </button>}
          <button className={styles.boton} type="button" onClick={() => { setAviso(''); setDialogo(true); }}>Salir</button>
        </div>
      </div>
      {mock && <p className={styles.estado}>Video de {vendedor.split(' ')[0]} · Muestra</p>}
    </section>
    <div className={`${styles.tarjeta} ${styles.secciones}`}>
      <header className={styles.pila}>
        <p className="eyebrow">{live.titulo}</p>
        <h1 ref={encabezado} tabIndex={-1}>Estás ayudando a {vendedor.split(' ')[0]}</h1>
        {!sinTareas && <p className={styles.meta}>Tus permisos: {nombresPermisos({ ...miembro, puede_productos: Boolean(tieneProductos && !productosDenegados),
          puede_vendido: Boolean(tienePagos && !pagosDenegados) }).join(' · ')}</p>}
        <p role="status">{fallo ? 'No pudimos actualizar tus permisos. Reintentamos solos.' : dialogo ? '' : aviso}</p>
      </header>
      {sinTareas && <section className={styles.pila}>
        <h2 className={styles.subtitulo}>Por ahora no tenés tareas</h2>
        <p>Las ventas se marcan solas cuando entra el pago. Si {vendedor.split(' ')[0]} te da otro permiso, aparece acá.</p>
      </section>}
      {estado === 'espera' && !sinTareas && <section className={styles.pila}>
        <h2 className={styles.subtitulo}>El live todavía no empezó</h2>
        <p>{tieneProductos && !productosDenegados ? 'Ya podés preparar productos.' : `Esperá a que ${vendedor.split(' ')[0]} empiece para ayudar.`}</p>
      </section>}
      {puedeChat && <section className={styles.pila} onFocusCapture={() => { chatTeniaFoco.current = true; }}
        onBlurCapture={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) chatTeniaFoco.current = false; }}>
        <h2 className={styles.subtitulo}>Chat</h2>
        <ul ref={chat} className={`${styles.lista} ${styles.chat}`} aria-label="Chat del live" tabIndex={0} onScroll={(e) => {
          const lista = e.currentTarget;
          seguir.current = lista.scrollHeight - lista.clientHeight - lista.scrollTop < 25;
        }}>
          {mensajes.map((m) => <li key={m.id}><MensajeChat mensaje={m} />
            {!m.esVendedor && <button className={styles.boton} type="button" aria-label={`Ocultar mensaje de ${m.autorNombre}`} onClick={async () => {
              if (!fuente) return;
              const r = await conLimite(fuente.ocultar(liveId, m.id)).catch(() => falloModeracion());
              setAviso(r.ok ? 'Mensaje ocultado.' : r.error);
              if (r.ok && chat.current?.contains(document.activeElement)) chat.current.focus();
              void refrescar();
            }}>Ocultar</button>}
          </li>)}
        </ul>
        <EscribirChat onEnviar={async (texto) => {
          if (!fuente) return 'Todavía estamos conectando al chat.';
          const r = await conLimite(fuente.enviar(liveId, texto)).catch(() => falloModeracion());
          if (r.ok) { setAviso('Mensaje enviado.'); seguir.current = true; }
          void refrescar();
          return r.ok ? null : r.error;
        }} />
      </section>}
      {fuente && tieneProductos && !productosDenegados && <ProductosModerador fuente={fuente} liveId={liveId}
        vendedor={vendedor} usuario={miembro.usuario_id} alAire={estado === 'en_vivo'}
        pideLista={pedido === 'lista'} alAtender={atendido} permisoPerdido={productosPerdidos} focoAlternativo={focoSala} />}
      {fuente && tienePagos && !pagosDenegados && <PagosModerador key={liveId} fuente={fuente} liveId={liveId} vendedor={vendedor}
        pedido={pedido && pedido !== 'lista' ? pedido.reserva : null} alAtender={atendido} permisoPerdido={pagosPerdidos} pagoAutomatico={pagoAutomatico} focoAlternativo={focoSala} />}
    </div>
    {dialogo && <Hoja titulo="¿Dejar de ayudar?" etiquetaCerrar="Cerrar" onCerrar={() => { if (!ocupado) setDialogo(false); }}>
      <p>Vas a salir del live y dejar de ayudar a {vendedor}.</p>
      <p role="status">{aviso}</p>
      <button className={pri} type="button" disabled={ocupado} onClick={() => setDialogo(false)}>Seguir ayudando</button>
      <button className={styles.boton} type="button" disabled={ocupado} onClick={() => void dejar()}>Salir del live</button>
    </Hoja>}
  </main>;
}
