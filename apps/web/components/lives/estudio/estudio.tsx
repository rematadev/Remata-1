'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GestionModeradores, useGestionModeradores } from '@/components/lives/moderadores/gestion';
import { AvisosReservas } from '@/components/lives/avisos-reservas';
import { Corregidas, LiveCortado, ProductosSacados, TagsQuitados, useSacados } from '@/components/avisos-remata/estudio';
import type { AvisoRemata } from '@/lib/avisos-remata/leer';
import type { AvisoVisible } from '@/lib/lives/avisos-reservas';
import { CargaRapida } from '@/components/lives/carga-rapida/carga-rapida';
import { finalizarLive, prepararCanalLive } from '@/lib/lives/actions';
import { aislar } from '@/lib/lives/estudio/aislar';
import { MENSAJES_CAMARA } from '@/lib/lives/estudio/camara';
import { crearEmision, type Emision, type EstadoEmision } from '@/lib/lives/estudio/emision';
import { crearEmisor as emisorReal, type CrearEmisor, type Medios } from '@/lib/lives/estudio/emisor';
import { crearFuente } from '@/lib/lives/estudio/crear-fuente';
import { prepararLive } from '@/lib/lives/estudio/salir';
import { esWebview } from '@/lib/lives/estudio/soporte';
import type { FuenteEstudio, ReservaVendedor, Resultado } from '@/lib/lives/estudio/types';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { agruparProductosLive } from '@/lib/lives/feed/lista-productos';
import type { ProductoLive } from '@/lib/lives/feed/types';
import { crearReloj, type Reloj } from '@/lib/lives/feed/reloj';
import { ConfirmarPago } from './confirmar-pago';
import { CampoTags } from './campo-tags';
import { AgregarProducto, DescartarLive, EditarProducto, QuitarProducto, TagsLive, TerminarLive } from './dialogos';
import { EnVivo } from './en-vivo';
import { elegirSiguiente, HojaLista, vendible } from './lista-productos';
import { AvisoPase, ProductosAlAire } from './productos-al-aire';
import { AvisoUrgente, PorCobrar, Vencidas } from './por-cobrar';
import { VolverAComprar } from './volver-a-comprar';
import { Preparar } from './preparar';
import { useAlAire } from './use-al-aire';
import { useCamara } from './use-camara';
import { useEstudio } from './use-estudio';
import { useOrdenDeLista } from './use-orden-de-lista';
import { useTags } from './use-tags';
import { usePaseAutomatico } from './use-pase-automatico';
import { usePestanas } from './use-pestanas';
import { VistaPrevia } from './vista-previa';
import styles from './estudio.module.css';

export type EstudioProps = {
  userId: string | null;
  /** Hora del servidor al generar la página: la primera referencia del reloj. */
  ahoraServidor: number;
  fuente?: FuenteEstudio | null;
  crearEmisor?: CrearEmisor;
  reloj?: Reloj;
};

export function Estudio({ userId, fuente: fuenteDada, ...resto }: EstudioProps) {
  const [fuente, setFuente] = useState<FuenteEstudio | null | undefined>(fuenteDada);

  useEffect(() => {
    if (fuenteDada === undefined) setFuente(crearFuente(userId, { prepararCanalLive, finalizarLive }));
  }, [fuenteDada, userId]);

  if (fuente === undefined) return <Aviso>Cargando el estudio…</Aviso>;
  if (fuente === null) {
    return <Aviso alerta>No pudimos abrir el estudio en este momento. Probá de nuevo en un rato.</Aviso>;
  }
  return <Sala fuente={fuente} userId={userId} equipoHabilitado={fuenteDada === undefined} {...resto} />;
}

function Aviso({ children, alerta = false }: { children: React.ReactNode; alerta?: boolean }) {
  return (
    <main className={styles.pagina}>
      <h1>Transmitir en vivo</h1>
      <p role={alerta ? 'alert' : 'status'}>{children}</p>
    </main>
  );
}

type Dialogo =
  | { tipo: 'editar' | 'quitar'; producto: ProductoLive }
  /** tituloLive: el que tendrá el live si la carga rápida tiene que crearlo. */
  | { tipo: 'carga' | 'agregar'; tituloLive: string }
  | { tipo: 'terminar' | 'descartar' | 'tags' };

const PERDIDA = {
  video: { que: 'Se perdió la cámara.', efecto: 'Los compradores no te ven.', boton: 'Recuperar cámara' },
  audio: { que: 'Se perdió el micrófono.', efecto: 'Los compradores no te escuchan.', boton: 'Recuperar micrófono' },
  todo: { que: 'Se perdieron la cámara y el micrófono.', efecto: 'Los compradores no te ven ni te escuchan.', boton: 'Recuperar cámara y micrófono' },
};

function Sala({ fuente, userId, ahoraServidor, crearEmisor = emisorReal, reloj: relojDado, equipoHabilitado }: Omit<EstudioProps, 'fuente'> & { fuente: FuenteEstudio; equipoHabilitado: boolean }) {
  const [reloj] = useState(() => {
    const propio = relojDado ?? crearReloj();
    if (!relojDado) propio.ajustar(ahoraServidor);
    return propio;
  });
  const estudio = useEstudio(fuente, reloj);
  const camara = useCamara();
  const [emision, setEmision] = useState<EstadoEmision>({ fase: 'inactiva' });
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  // Aparte de los demás: un aviso puede abrirlo encima de una carga a medio hacer sin perderla.
  const [pago, setPago] = useState<ReservaVendedor | null>(null);
  const [reservaPedida, setReservaPedida] = useState<string | null>(null);
  /** Reservas con una confirmación enviada de la que no sabemos el resultado. */
  const [dudosas, setDudosas] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const iniciando = useRef(false);
  const [lista, setLista] = useState<HTMLElement | null>(null);
  const [errorLista, setErrorLista] = useState('');
  const [vozLista, setVozLista] = useState('');
  const [cambiandoPantalla, setCambiandoPantalla] = useState(false);
  const cambioPantalla = useRef(false);
  const finEnCurso = useRef(false);
  const emisora = useRef(false);
  const [enWebview, setEnWebview] = useState(false);
  const [terminado, setTerminado] = useState<{ motivo: string; corte?: AvisoRemata } | null>(null);

  const medidas = useRef({ ancho: 0, alto: 0 });
  const stream = useRef<MediaStream | null>(null);
  stream.current = camara.stream;
  const transmision = useRef<Emision | null>(null);
  const descartado = useRef<string | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const [desplazada, setDesplazada] = useState(false);
  // Cambia al descartar un live: el formulario de preparar empieza vacío.
  const [preparacion, setPreparacion] = useState(0);

  const medios = useCallback((): Medios | null => {
    const actual = stream.current;
    if (!actual) return null;
    const video = actual.getVideoTracks();
    const audio = actual.getAudioTracks();
    if (!video.length && !audio.length) return null;
    return {
      video: video.length ? new MediaStream(video) : null,
      audio: audio.length ? new MediaStream(audio) : null,
      ...medidas.current,
    };
  }, []);

  useEffect(() => {
    const sincronizar = async () => {
      const enviado = performance.now();
      try {
        const respuesta = await fetch('/lives/hora', { cache: 'no-store' });
        const { ahora } = (await respuesta.json()) as { ahora: number };
        if (respuesta.ok && Number.isFinite(ahora)) reloj.ajustar(ahora, performance.now() - enviado);
      } catch (e) {
        console.error('estudio: no se pudo sincronizar la hora', e);
      }
    };
    const alVolver = () => document.visibilityState === 'visible' && void sincronizar();
    if (!relojDado) void sincronizar();
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [reloj, relojDado]);

  const { live, habilitada, releer } = estudio;
  const tags = useTags(fuente, live?.id);
  const retirados = useSacados(fuente, live);
  const sacados = retirados.filter((a) => a.accion === 'producto_sacado');
  const corregidas = retirados.filter((a) => a.accion === 'publicacion_corregida');
  const tagsQuitados = retirados.filter((a) => a.accion === 'tag_quitado');
  const equipo = useGestionModeradores(habilitada && live?.estado !== 'finalizado' ? live?.id ?? null : null, userId, equipoHabilitado);
  const [abridorEquipo, setAbridorEquipo] = useState<HTMLButtonElement | null>(null);
  const cantidadEquipo = equipo.datos?.miembros.filter((m) => !m.quitado_en).length ?? 0;
  // Un live que se acaba de descartar acá no es un cierre ajeno.
  const cerrado = live?.estado === 'finalizado' && live.id !== descartado.current;
  const sinCamara = !habilitada || terminado !== null || cerrado;

  const { abrir, apagar } = camara;
  useEffect(() => {
    if (estudio.cargando || sinCamara) return;
    if (esWebview(navigator.userAgent)) return setEnWebview(true);
    void abrir();
  }, [estudio.cargando, sinCamara, abrir]);

  useEffect(() => {
    if (camara.stream) void transmision.current?.cambiarMedios();
  }, [camara.stream]);

  const soltar = useCallback(() => {
    transmision.current?.detener();
    transmision.current = null;
    apagar();
  }, [apagar]);
  useEffect(() => () => transmision.current?.detener(), []);

  // El aviso puede llegar antes que la reserva: se abre apenas la trae la relectura.
  useEffect(() => {
    if (!reservaPedida) return;
    const reserva = estudio.reservas.find((r) => r.id === reservaPedida);
    if (reserva) {
      setReservaPedida(null);
      setPago(reserva);
      return;
    }
    const espera = setTimeout(() => {
      setReservaPedida(null);
      setAviso('No encontramos esa reserva abierta. Puede que ya se haya cerrado.');
    }, 6000);
    return () => clearTimeout(espera);
  }, [estudio.reservas, reservaPedida]);

  // Con QR nadie confirma: si se activó con la hoja abierta o pedida, se cierra y se explica.
  const { conQr, marcarConQr } = estudio;
  useEffect(() => {
    if (!conQr || (!pago && !reservaPedida)) return;
    setPago(null);
    setReservaPedida(null);
    setAviso('El pago se confirma solo cuando entra.');
  }, [conQr, pago, reservaPedida]);

  // Cierre que no pidió esta pantalla: otro dispositivo o moderación.
  useEffect(() => {
    if (!habilitada) {
      soltar();
      setDialogo(null);
      setPago(null);
      setReservaPedida(null);
      setLista(null);
      setAbridorEquipo(null);
    } else if (cerrado && !terminado) {
      soltar();
      setDialogo(null);
      setPago(null);
      setReservaPedida(null);
      setLista(null);
      setAbridorEquipo(null);
      setTerminado({ motivo: 'El live se finalizó fuera de esta pantalla (desde otro dispositivo o por moderación). Apagamos la cámara.' });
      // Si fue Remata se explica; sin esa respuesta queda el mensaje de siempre.
      void fuente.avisosRemata?.().then((avisos) => {
        const corte = avisos?.find((a) => a.accion === 'live_cortado' && a.live_id === live?.id);
        if (corte) setTerminado((actual) => actual && { ...actual, corte });
      }).catch((e: unknown) => console.error('estudio: no se pudo saber quién cortó el live', e));
    }
  }, [habilitada, cerrado, terminado, soltar, fuente, live?.id]);

  const transmitiendo = ['conectando', 'al_aire', 'reconectando'].includes(emision.fase);
  // Atrás no reemplaza la carga rápida: se perdería lo escrito.
  const alAire = useAlAire(transmitiendo, () => {
    setPago(null);
    setDialogo((d) => (d?.tipo === 'carga' ? d : { tipo: 'terminar' }));
  });

  const { otraEmite, tomar } = usePestanas(live && !cerrado ? live.id : null, transmitiendo, () => {
    emisora.current = false;
    transmision.current?.detener();
    setDesplazada(true);
  });

  const alAireEnPantalla = habilitada && !terminado && live?.estado === 'en_vivo';
  emisora.current = Boolean(alAireEnPantalla && transmitiendo && !desplazada && !otraEmite);
  useEffect(() => {
    if (alAireEnPantalla && raiz.current) return aislar(raiz.current);
  }, [alAireEnPantalla]);

  // Si lo que abrió la carga rápida ya no está, el foco queda en la pantalla y no en el body.
  const cargando = dialogo?.tipo === 'carga';
  const estabaCargando = useRef(false);
  useEffect(() => {
    const cerrada = estabaCargando.current && !cargando;
    estabaCargando.current = cargando;
    const principal = raiz.current?.querySelector('main');
    if (!cerrada || !principal || document.activeElement !== document.body) return;
    principal.tabIndex = -1;
    principal.focus();
  }, [cargando]);

  async function transmitir(liveId: string) {
    transmision.current?.detener();
    setDesplazada(false);
    // Las otras pestañas tienen que soltar la emisión antes de que esta conecte.
    tomar(liveId);
    transmision.current = crearEmision({
      liveId,
      fuente,
      crearEmisor,
      medios,
      alCambiar: (estado) => {
        setEmision(estado);
        if (estado.fase === 'terminada') void releer();
      },
    });
    const bien = await transmision.current.comenzar();
    await releer();
    return bien;
  }

  async function salir(titulo: string) {
    if (iniciando.current || orden.actualizando) return;
    iniciando.current = true;
    setOcupado(true);
    setError('');
    tags.alSalir();
    try {
      const armado = await prepararLive(fuente, { live, titulo, elegidos: [], catalogo: estudio.catalogo });
      if (!armado.ok) {
        setError(armado.error);
        await releer();
      } else {
        tags.vincular(armado.liveId);
        if ((await fuente.obtener(armado.liveId))?.estado === 'en_vivo') {
          // Se inició desde otro lado: tomar esa emisión se pide a propósito.
          await releer();
        } else {
          await transmitir(armado.liveId);
        }
      }
    } catch (e) {
      console.error('estudio: no se pudo salir en vivo', e);
      setError('No pudimos salir en vivo. Revisá tu conexión e intentá de nuevo.');
    }
    iniciando.current = false;
    setOcupado(false);
  }

  async function obtenerLiveId(titulo: string): Promise<Resultado> {
    const abierto = live ?? await fuente.liveAbierto();
    if (abierto) return { ok: true, id: abierto.id };
    const resultado = await prepararLive(fuente, { live: null, titulo, elegidos: [], catalogo: estudio.catalogo });
    return resultado.ok ? { ok: true, id: resultado.liveId } : { ok: false, codigo: null, error: resultado.error };
  }

  const preparandoEquipo = useRef(false);
  async function abrirEquipo(titulo: string, abridor: HTMLButtonElement) {
    if (live) { setAbridorEquipo(abridor); return; }
    if (preparandoEquipo.current || iniciando.current) return;
    preparandoEquipo.current = true;
    setError('');
    const r = await conLimite(obtenerLiveId(titulo)).catch(() => ({ ok: false as const, error: 'No pudimos preparar el live.' }));
    if (r.ok) { await releer(); setAbridorEquipo(abridor); }
    else setError(r.error);
    preparandoEquipo.current = false;
  }

  async function accion(hacer: () => Promise<Resultado>): Promise<Resultado> {
    try {
      return await conLimite(hacer());
    } catch (e) {
      console.error('estudio: falló la acción', e);
      return { ok: false, codigo: null, error: 'No pudimos completar la acción. Intentá de nuevo.' };
    } finally {
      await releer();
    }
  }

  async function escribir(liveId: string, texto: string): Promise<string | null> {
    try {
      const salida = await conLimite(fuente.enviarMensaje(liveId, texto));
      if (!salida.ok) return salida.error;
    } catch (e) {
      console.error('estudio: no se envió el mensaje', e);
      return 'No sabemos si el mensaje se envió. Fijate en el chat antes de repetirlo.';
    }
    void releer();
    return null;
  }

  const avisar = async (hacer: () => Promise<Resultado>) => {
    const salida = await accion(hacer);
    setAviso(salida.ok ? '' : salida.error);
  };

  async function terminar(liveId: string): Promise<Resultado> {
    if (finEnCurso.current) return { ok: false, codigo: null, error: 'El live se está terminando.' };
    finEnCurso.current = true;
    try {
      const salida = await fuente.finalizar(liveId);
      if (!salida.ok) return salida;
      setTerminado({ motivo: 'Cortaste la transmisión y apagamos la cámara.' });
      setDialogo(null);
      setLista(null);
      soltar();
      await releer();
      return salida;
    } catch (e) {
      console.error('estudio: no se pudo terminar el live', e);
      return { ok: false, codigo: null, error: 'No pudimos terminar el live. Intentá de nuevo.' };
    } finally {
      finEnCurso.current = false;
    }
  }

  async function descartar(liveId: string): Promise<Resultado> {
    descartado.current = liveId;
    let salida: Resultado;
    try {
      salida = await fuente.finalizar(liveId);
    } catch (e) {
      console.error('estudio: no se pudo descartar el live', e);
      salida = { ok: false, codigo: null, error: 'No pudimos descartar el live. Intentá de nuevo.' };
    }
    if (!salida.ok) {
      descartado.current = null;
      return salida;
    }
    setDialogo(null);
    setError('');
    setVozLista('');
    setErrorLista('');
    setEmision({ fase: 'inactiva' });
    setPreparacion((n) => n + 1);
    tags.reiniciar();
    estudio.olvidar();
    return salida;
  }

  const ahora = reloj.ahora();
  const grupos = agruparProductosLive(live ?? { productos: [], productoMostradoId: null });
  // El pase automático solo usa productos nuevos; repetir uno lo decide quien vende.
  const { nuevo: siguiente, repetido } = elegirSiguiente(grupos, ahora);

  async function pantalla(hacer: () => Promise<Resultado>): Promise<Resultado> {
    if (cambioPantalla.current || finEnCurso.current) return { ok: false, codigo: null, error: 'Esperá a que termine el cambio en pantalla.' };
    cambioPantalla.current = true;
    setCambiandoPantalla(true);
    const salida = await accion(hacer);
    cambioPantalla.current = false;
    setCambiandoPantalla(false);
    return salida;
  }

  function pasar(desde: string | null, reserva?: { venceEn: string | null }) {
    if (!live || !siguiente || cambioPantalla.current || finEnCurso.current) return false;
    void pantalla(async () => {
      if (reserva) {
        // Realtime puede llegar tarde en segundo plano: no pases si la reserva ya cerró.
        const vigente = await fuente.obtener(live.id);
        const actual = vigente?.productos.find((p) => p.id === desde);
        if (!emisora.current || vigente?.estado !== 'en_vivo' || vigente.productoMostradoId !== desde ||
          actual?.estado !== 'reservado' || actual.venceEn !== reserva.venceEn ||
          (actual.venceEn && Date.parse(actual.venceEn) <= reloj.ahora()) ||
          !agruparProductosLive(vigente).siguientes.some((p) => vendible(p, reloj.ahora()))) return { ok: true };
      }
      const salida = await fuente.pasarSiguiente(live.id, desde);
      if (!salida.ok) return salida;
      estudio.confirmarPantalla(live.id, desde, salida.id);
      setVozLista(salida.id
        ? `Ahora: ${live.productos.find((p) => p.id === salida.id)?.titulo ?? 'otro producto'}.`
        : 'No quedan productos en la lista.');
      return { ok: true };
    }).then((salida) => setErrorLista(salida.ok ? '' : salida.error));
    return true;
  }

  const auto = usePaseAutomatico({
    liveId: live?.id ?? null,
    id: grupos.ahora?.id ?? null,
    estado: grupos.ahora?.estado,
    venceEn: grupos.ahora?.venceEn ?? null,
    activo: emisora.current,
    haySiguiente: Boolean(siguiente),
    pasar: (desde) => pasar(desde, { venceEn: grupos.ahora?.venceEn ?? null }),
  });

  async function mostrar(id: string | null) {
    if (!live || id === live.productoMostradoId) return false;
    const salida = await pantalla(() => fuente.mostrar(live.id, id));
    setErrorLista(salida.ok ? '' : salida.error);
    if (salida.ok) {
      setLista(null);
      setVozLista(id ? `Ahora: ${live.productos.find((p) => p.id === id)?.titulo ?? 'otro producto'}.` : 'No estás mostrando ningún producto.');
    }
    return salida.ok;
  }

  const orden = useOrdenDeLista(live?.id, grupos.siguientes, (id, ids) => accion(() => fuente.reordenar(id, ids)), setVozLista, setErrorLista);
  const gruposVisibles = { ...grupos, siguientes: orden.productos };
  const listaVisible = alAireEnPantalla && lista !== null && dialogo === null && pago === null;
  const listaControles = {
    ahoraMs: ahora,
    cambiandoPantalla,
    ordenando: ocupado,
    onMover: orden.mover,
    onEditar: (producto: ProductoLive) => setDialogo({ tipo: 'editar', producto }),
    onQuitar: (producto: ProductoLive) => setDialogo({ tipo: 'quitar', producto }),
  };
  const feedbackLista = (
    <>
      {errorLista && <p className={styles.aviso} role="alert">{errorLista}</p>}
      <p className={vozLista === 'Guardando el orden…' ? styles.meta : styles.sr} role="status">{vozLista}</p>
    </>
  );
  const avisoPase = <AvisoPase ahora={grupos.ahora} auto={auto} siguiente={siguiente?.titulo} />;
  const avisoReservas = <>
    <Vencidas vencidas={estudio.vencidas} live={live} onQuitar={estudio.quitarVencida} />
    <VolverAComprar personas={estudio.sinRecompra} permitir={(id) => accion(() => fuente.permitirRecompra(id))} />
  </>;
  const confirmar = setPago;
  const cerrarPago = (r: ReservaVendedor) => setPago((actual) => (actual?.id === r.id ? null : actual));
  function accionAviso(a: AvisoVisible) {
    if (a.tipo === 'compra' || a.tipo === 'pago') {
      return conQr ? null : { texto: 'Registrar el pago', ir: () => { setReservaPedida(a.reserva_id); void releer(); } };
    }
    // Con una ventana abierta, la lista aparece al cerrarla.
    return alAireEnPantalla
      ? { texto: 'Ver la lista', ir: () => setLista(raiz.current?.querySelector<HTMLButtonElement>('[data-lista-live]') ?? null) }
      : null;
  }
  const cobros = (
    <>
      <p role="status" className={aviso ? styles.aviso : styles.sr}>{aviso}</p>
      {!listaVisible && avisoReservas}
      {!conQr && <AvisoUrgente reservas={estudio.reservas} ahora={ahora} onConfirmar={confirmar} />}
      <PorCobrar reservas={estudio.reservas} ahora={ahora} conQr={conQr} onConfirmar={confirmar} />
    </>
  );
  const vista = (
    <VistaPrevia
      stream={camara.stream}
      onMedida={(ancho, alto) => {
        medidas.current = { ancho, alto };
        transmision.current?.encuadrar(ancho, alto);
      }}
    />
  );
  const { falta } = camara;
  const perdido = (camara.stream ? falta.video || falta.audio : transmitiendo)
    ? PERDIDA[falta.video && falta.audio ? 'todo' : falta.video ? 'video' : 'audio']
    : null;
  const falloCamara = (perdido || camara.fallo) && (
    <div className={styles.urgente}>
      {perdido && (
        <p role="alert">
          {perdido.que}{' '}
          {live?.estado === 'en_vivo' ? `${perdido.efecto} El live y las ventas siguen abiertos.` : 'Recuperala para salir en vivo.'}
        </p>
      )}
      {camara.fallo && <p role={perdido ? undefined : 'alert'}>{MENSAJES_CAMARA[camara.fallo]}</p>}
      <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => void camara.recuperar()}>
        {perdido?.boton ?? 'Reintentar cámara'}
      </button>
    </div>
  );
  const avisos = (
    <>
      {enWebview && (
        <p role="alert" className={styles.urgente}>
          Desde el navegador de otra app no se puede transmitir. Abrí esta página en Chrome o Safari.
        </p>
      )}
      {estudio.fallo && <p role="alert" className={styles.aviso}>No pudimos actualizar. Revisá tu conexión; reintentamos solos.</p>}
      {falloCamara}
    </>
  );

  const campoTags = <CampoTags control={tags} subcategorias={(live?.productos ?? [])
    .map((p) => estudio.catalogo.find((c) => c.id === p.productoId)?.subcategoria ?? '')} />;

  let contenido;
  if (estudio.cargando) {
    contenido = <Aviso>Cargando el estudio…</Aviso>;
  } else if (!habilitada) {
    contenido = <Aviso alerta>Tu cuenta está suspendida. El live se terminó y apagamos la cámara.</Aviso>;
  } else if (terminado?.corte) {
    contenido = (
      <main className={styles.pagina}>
        <LiveCortado corte={terminado.corte} ahora={ahora} />
        {cobros}
        <Link href={'/mis-subastas' as Route} className={`${styles.btn} ${styles.pri}`}>Ver mis ventas</Link>
      </main>
    );
  } else if (terminado) {
    contenido = (
      <main className={styles.pagina}>
        <h1>Tu live terminó</h1>
        <p role="status">{terminado.motivo}</p>
        {cobros}
        {!estudio.reservas.length && <p>No quedan reservas por {conQr ? 'cobrar' : 'confirmar'}.</p>}
        <div className={styles.dos}>
          <button
            type="button"
            className={`${styles.btn} ${styles.pri}`}
            onClick={() => {
              setTerminado(null);
              setEmision({ fase: 'inactiva' });
              tags.reiniciar();
              estudio.olvidar();
            }}
          >
            Preparar otro live
          </button>
          <Link href="/vender" className={`${styles.btn} ${styles.sec}`}>Volver a vender</Link>
        </div>
      </main>
    );
  } else if (live?.estado === 'en_vivo') {
    contenido = (
      <EnVivo
        live={live}
        mensajes={estudio.mensajes}
        emision={emision}
        camara={camara}
        vista={vista}
        desplazada={desplazada}
        otraEmite={otraEmite}
        avisoPase={!listaVisible && avisoPase}
        moderadores={equipoHabilitado && <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={(e) => setAbridorEquipo(e.currentTarget)}>Moderadores{cantidadEquipo ? ` · ${cantidadEquipo}` : ''}</button>}
        tags={<button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => setDialogo({ tipo: 'tags' })}>Tags{tags.tags.length ? ` · ${tags.tags.length}` : ''}</button>}
        onTerminar={() => setDialogo({ tipo: 'terminar' })}
        onTransmitir={() => void transmitir(live.id)}
        productos={
          <ProductosAlAire grupos={gruposVisibles} siguiente={(siguiente ?? repetido)?.titulo} repite={Boolean(repetido)} {...listaControles}
            onPasar={() => { if (repetido) void mostrar(repetido.id); else if (pasar(live.productoMostradoId)) auto.cancelar(); }}
            onOcultar={() => void mostrar(null)} onLista={setLista}
            onAgregar={() => setDialogo({ tipo: 'agregar', tituloLive: live.titulo })}
            onCargar={() => setDialogo({ tipo: 'carga', tituloLive: live.titulo })}
          />
        }
        onOcultar={(id) => void avisar(() => fuente.ocultarMensaje(id))}
        onEscribir={(texto) => escribir(live.id, texto)}
      >
        <ProductosSacados avisos={sacados} catalogo={estudio.catalogo} />
        <Corregidas avisos={corregidas} catalogo={estudio.catalogo} />
        <TagsQuitados avisos={tagsQuitados} />
        {avisos}
        {alAire.estuvoOculta && (
          <div className={styles.urgente}>
            <p role="alert">La página estuvo en segundo plano y el video pudo haberse cortado. Revisá que se siga viendo.</p>
            <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={alAire.entendido}>Entendido</button>
          </div>
        )}
        {tags.error && dialogo?.tipo !== 'tags' && (
          <div className={styles.urgente}>
            <p role="alert">{tags.error}</p>
            {tags.reintento && <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={tags.reintentar}>{tags.reintento}</button>}
          </div>
        )}
        {!listaVisible && feedbackLista}
        {cobros}
      </EnVivo>
    );
  } else {
    contenido = (
      <main>
        <div className={styles.pagina}>
          <ProductosSacados avisos={sacados} catalogo={estudio.catalogo} />
          <Corregidas avisos={corregidas} catalogo={estudio.catalogo} />
          <TagsQuitados avisos={tagsQuitados} />
          {avisos}
          {emision.fase === 'fallo' && <p role="alert" className={styles.error}>{emision.error}</p>}
          {cobros}
        </div>
        <Preparar
          key={preparacion}
          tags={campoTags}
          live={live}
          productos={orden.productos}
          listaControles={listaControles}
          feedback={feedbackLista}
          camara={camara}
          vista={vista}
          ocupado={ocupado || orden.actualizando}
          error={error}
          onSalir={(titulo) => void salir(titulo)}
          onAgregar={(tituloLive) => setDialogo({ tipo: 'agregar', tituloLive })}
          onDescartar={() => setDialogo({ tipo: 'descartar' })}
          onModeradores={equipoHabilitado ? (titulo, abridor) => void abrirEquipo(titulo, abridor) : undefined}
          cantidadModeradores={cantidadEquipo}
          onCargar={(tituloLive) => setDialogo({ tipo: 'carga', tituloLive })}
        />
      </main>
    );
  }

  const enLive = new Set(live?.productos.map((p) => p.productoId));
  return (
    <div ref={raiz} className={styles.raiz}>
      {contenido}
      {equipoHabilitado && userId && habilitada && (
        <AvisosReservas columna="vendedor_id" id={userId} comoConfirmar="Revisá tu cuenta y registrá el pago." accion={accionAviso} />
      )}
      {abridorEquipo && habilitada && !terminado && !cerrado && live && <GestionModeradores gestion={equipo} userId={userId} cerrar={() => setAbridorEquipo(null)} abridor={abridorEquipo} />}
      {listaVisible && <HojaLista {...listaControles} grupos={gruposVisibles} abridor={lista}
        onMostrar={mostrar} onCerrar={() => setLista(null)} feedback={<>{feedbackLista}{avisoReservas}</>} pie={avisoPase} />}
      {live && dialogo?.tipo === 'editar' && (
        <EditarProducto producto={dialogo.producto}
          guardar={(precio, descripcion) => accion(() => fuente.editar(dialogo.producto.id, precio, descripcion))}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {live && dialogo?.tipo === 'quitar' && (
        <QuitarProducto producto={dialogo.producto}
          quitar={async () => {
            const salida = await accion(() => fuente.quitar(dialogo.producto.id));
            if (salida.ok) setVozLista(`${dialogo.producto.titulo} salió de la lista. Sigue en Mis publicaciones.`);
            return salida;
          }}
          onCerrar={() => setDialogo(null)} alternativa={() => lista ?? raiz.current?.querySelector('[data-lista-live], [aria-label="Agregar del catálogo"]') ?? null}
        />
      )}
      {dialogo?.tipo === 'agregar' && (
        <AgregarProducto
          disponibles={estudio.catalogo.filter((p) => !enLive.has(p.id) && !sacados.some((a) => a.producto_id === p.id))}
          agregar={(id, precio) => accion(async () => {
            const abierto = await obtenerLiveId(dialogo.tituloLive);
            if (!abierto.ok) return abierto;
            if (!abierto.id) return { ok: false, codigo: null, error: 'No pudimos abrir el live.' };
            const salida = await fuente.agregarProducto(abierto.id, id, precio);
            const nombre = estudio.catalogo.find((p) => p.id === id)?.titulo;
            if (salida.ok && nombre) setVozLista(`${nombre} se agregó al final de la lista.`);
            return salida;
          })}
          onCerrar={() => setDialogo(null)}
          onCargar={() => setDialogo({ tipo: 'carga', tituloLive: dialogo.tituloLive })}
        />
      )}
      {dialogo?.tipo === 'carga' && (
        <CargaRapida
          userId={userId}
          alAire={live?.estado === 'en_vivo'}
          stream={camara.falta.video ? null : camara.stream}
          girarCamara={camara.camaras.length > 1 ? camara.girar : undefined}
          servicios={fuente.serviciosCarga}
          obtenerLiveId={() => obtenerLiveId(dialogo.tituloLive)}
          mostrar={(liveId, itemId) => pantalla(() => fuente.mostrar(liveId, itemId))}
          onCreado={(producto) => {
            setVozLista(`${producto.titulo} se agregó al final de la lista.`);
            void releer();
          }}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {live && dialogo?.tipo === 'tags' && <TagsLive onCerrar={() => setDialogo(null)}>{campoTags}</TagsLive>}
      {live && dialogo?.tipo === 'terminar' && <TerminarLive terminar={() => terminar(live.id)} onCerrar={() => setDialogo(null)} />}
      {live && dialogo?.tipo === 'descartar' && <DescartarLive descartar={() => descartar(live.id)} onCerrar={() => setDialogo(null)} />}
      {/* Al final: queda delante de cualquier otra ventana. */}
      {pago && !conQr && (
        <ConfirmarPago
          key={pago.id}
          reserva={pago}
          vencida={Date.parse(pago.venceEn) <= ahora}
          cerrada={!estudio.reservas.some((r) => r.id === pago.id)}
          vendida={live?.productos.find((p) => p.id === pago.liveProductoId)?.estado === 'vendido'}
          dudosa={dudosas.includes(pago.id)}
          onDuda={(id, hay) => setDudosas((lista) => [...lista.filter((x) => x !== id), ...(hay ? [id] : [])])}
          confirmar={async (id) => {
            const salida = await fuente.confirmarPago(id);
            if (!salida.ok && salida.codigo === 'PAGO_AUTOMATICO') {
              marcarConQr();
              void releer();
            }
            return salida;
          }}
          onVendido={(r) => {
            cerrarPago(r);
            setAviso(`Venta confirmada: ${r.titulo} para ${r.compradorNombre}.`);
            void releer();
          }}
          onVendidaAfuera={(r) => {
            cerrarPago(r);
            setAviso(`${r.titulo} se marcó como vendido.`);
          }}
          onCerrar={() => {
            setPago(null);
            void releer();
          }}
        />
      )}
    </div>
  );
}
