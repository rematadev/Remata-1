'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CargaRapida } from '@/components/lives/carga-rapida/carga-rapida';
import { finalizarLive, prepararCanalLive } from '@/lib/lives/actions';
import { aislar } from '@/lib/lives/estudio/aislar';
import { MENSAJES_CAMARA } from '@/lib/lives/estudio/camara';
import { crearEmision, type Emision, type EstadoEmision } from '@/lib/lives/estudio/emision';
import { crearEmisor as emisorReal, type CrearEmisor, type Medios } from '@/lib/lives/estudio/emisor';
import { crearFuente } from '@/lib/lives/estudio/crear-fuente';
import { prepararLive, type Eleccion } from '@/lib/lives/estudio/salir';
import { esWebview } from '@/lib/lives/estudio/soporte';
import type { FuenteEstudio, ReservaVendedor, Resultado } from '@/lib/lives/estudio/types';
import { conLimite } from '@/lib/lives/feed/con-limite';
import type { ProductoLive } from '@/lib/lives/feed/types';
import { crearReloj, type Reloj } from '@/lib/lives/feed/reloj';
import { ConfirmarPago } from './confirmar-pago';
import { AgregarProducto, CambiarPrecio, DescartarLive, TerminarLive } from './dialogos';
import { EnVivo } from './en-vivo';
import { AvisoUrgente, PorCobrar, Vencidas } from './por-cobrar';
import { Preparar } from './preparar';
import { useAlAire } from './use-al-aire';
import { useCamara } from './use-camara';
import { useEstudio } from './use-estudio';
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
  return <Sala fuente={fuente} userId={userId} {...resto} />;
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
  | { tipo: 'pago'; reserva: ReservaVendedor }
  | { tipo: 'precio'; producto: ProductoLive }
  /** tituloLive: el que tendrá el live si la carga rápida tiene que crearlo. */
  | { tipo: 'carga'; tituloLive: string }
  | { tipo: 'agregar' | 'terminar' | 'descartar' };

const PERDIDA = {
  video: { que: 'Se perdió la cámara.', efecto: 'Los compradores no te ven.', boton: 'Recuperar cámara' },
  audio: { que: 'Se perdió el micrófono.', efecto: 'Los compradores no te escuchan.', boton: 'Recuperar micrófono' },
  todo: { que: 'Se perdieron la cámara y el micrófono.', efecto: 'Los compradores no te ven ni te escuchan.', boton: 'Recuperar cámara y micrófono' },
};

function Sala({ fuente, userId, ahoraServidor, crearEmisor = emisorReal, reloj: relojDado }: Omit<EstudioProps, 'fuente'> & { fuente: FuenteEstudio }) {
  const [reloj] = useState(() => {
    const propio = relojDado ?? crearReloj();
    if (!relojDado) propio.ajustar(ahoraServidor);
    return propio;
  });
  const estudio = useEstudio(fuente, reloj);
  const camara = useCamara();
  const [emision, setEmision] = useState<EstadoEmision>({ fase: 'inactiva' });
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  /** Reservas con una confirmación enviada de la que no sabemos el resultado. */
  const [dudosas, setDudosas] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [enWebview, setEnWebview] = useState(false);
  const [terminado, setTerminado] = useState<{ motivo: string } | null>(null);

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

  // Cierre que no pidió esta pantalla: otro dispositivo o moderación.
  useEffect(() => {
    if (!habilitada) {
      soltar();
      setDialogo(null);
    } else if (cerrado && !terminado) {
      soltar();
      setDialogo(null);
      setTerminado({ motivo: 'El live se finalizó fuera de esta pantalla (desde otro dispositivo o por moderación). Apagamos la cámara.' });
    }
  }, [habilitada, cerrado, terminado, soltar]);

  const transmitiendo = ['conectando', 'al_aire', 'reconectando'].includes(emision.fase);
  // Atrás no reemplaza la carga rápida: se perdería lo escrito.
  const alAire = useAlAire(transmitiendo, () => setDialogo((d) => (d?.tipo === 'carga' ? d : { tipo: 'terminar' })));

  const { otraEmite, tomar } = usePestanas(live && !cerrado ? live.id : null, transmitiendo, () => {
    transmision.current?.detener();
    setDesplazada(true);
  });

  const alAireEnPantalla = habilitada && !terminado && live?.estado === 'en_vivo';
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

  async function salir(titulo: string, elegidos: Eleccion[]) {
    setOcupado(true);
    setError('');
    try {
      const armado = await prepararLive(fuente, { live, titulo, elegidos, catalogo: estudio.catalogo });
      if (!armado.ok) {
        setError(armado.error);
        await releer();
      } else if ((await fuente.obtener(armado.liveId))?.estado === 'en_vivo') {
        // Se inició desde otro lado: tomar esa emisión se pide a propósito.
        await releer();
      } else {
        await transmitir(armado.liveId);
      }
    } catch (e) {
      console.error('estudio: no se pudo salir en vivo', e);
      setError('No pudimos salir en vivo. Revisá tu conexión e intentá de nuevo.');
    }
    setOcupado(false);
  }

  async function accion(hacer: () => Promise<Resultado>): Promise<Resultado> {
    try {
      const salida = await hacer();
      await releer();
      return salida;
    } catch (e) {
      console.error('estudio: falló la acción', e);
      return { ok: false, codigo: null, error: 'No pudimos completar la acción. Intentá de nuevo.' };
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
    try {
      const salida = await fuente.finalizar(liveId);
      if (!salida.ok) return salida;
      setTerminado({ motivo: 'Cortaste la transmisión y apagamos la cámara.' });
      setDialogo(null);
      soltar();
      await releer();
      return salida;
    } catch (e) {
      console.error('estudio: no se pudo terminar el live', e);
      return { ok: false, codigo: null, error: 'No pudimos terminar el live. Intentá de nuevo.' };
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
    setEmision({ fase: 'inactiva' });
    setPreparacion((n) => n + 1);
    estudio.olvidar();
    return salida;
  }

  const ahora = reloj.ahora();
  const confirmar = (reserva: ReservaVendedor) => setDialogo({ tipo: 'pago', reserva });
  const cobros = (
    <>
      <p role="status" className={aviso ? styles.aviso : styles.sr}>{aviso}</p>
      <Vencidas vencidas={estudio.vencidas} onQuitar={estudio.quitarVencida} />
      <AvisoUrgente reservas={estudio.reservas} ahora={ahora} onConfirmar={confirmar} />
      <PorCobrar reservas={estudio.reservas} ahora={ahora} onConfirmar={confirmar} />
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

  let contenido;
  if (estudio.cargando) {
    contenido = <Aviso>Cargando el estudio…</Aviso>;
  } else if (!habilitada) {
    contenido = <Aviso alerta>Tu cuenta está suspendida. El live se terminó y apagamos la cámara.</Aviso>;
  } else if (terminado) {
    contenido = (
      <main className={styles.pagina}>
        <h1>Tu live terminó</h1>
        <p role="status">{terminado.motivo}</p>
        {cobros}
        {!estudio.reservas.length && <p>No quedan reservas por confirmar.</p>}
        <div className={styles.dos}>
          <button
            type="button"
            className={`${styles.btn} ${styles.pri}`}
            onClick={() => {
              setTerminado(null);
              setEmision({ fase: 'inactiva' });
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
        onTerminar={() => setDialogo({ tipo: 'terminar' })}
        onTransmitir={() => void transmitir(live.id)}
        onMostrar={(id) => void avisar(() => fuente.mostrar(live.id, id))}
        onPrecio={(producto) => setDialogo({ tipo: 'precio', producto })}
        onAgregar={() => setDialogo({ tipo: 'agregar' })}
        onCargar={() => setDialogo({ tipo: 'carga', tituloLive: live.titulo })}
        onOcultar={(id) => void avisar(() => fuente.ocultarMensaje(id))}
        onEscribir={(texto) => escribir(live.id, texto)}
      >
        {avisos}
        {alAire.estuvoOculta && (
          <div className={styles.urgente}>
            <p role="alert">La página estuvo en segundo plano y el video pudo haberse cortado. Revisá que se siga viendo.</p>
            <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={alAire.entendido}>Entendido</button>
          </div>
        )}
        {cobros}
      </EnVivo>
    );
  } else {
    contenido = (
      <main>
        <div className={styles.pagina}>
          {avisos}
          {emision.fase === 'fallo' && <p role="alert" className={styles.error}>{emision.error}</p>}
          {cobros}
        </div>
        <Preparar
          key={preparacion}
          live={live}
          catalogo={estudio.catalogo}
          camara={camara}
          vista={vista}
          ocupado={ocupado}
          error={error}
          onSalir={(titulo, elegidos) => void salir(titulo, elegidos)}
          onDescartar={() => setDialogo({ tipo: 'descartar' })}
          onCargar={(tituloLive) => setDialogo({ tipo: 'carga', tituloLive })}
        />
      </main>
    );
  }

  const enLive = new Set(live?.productos.map((p) => p.productoId));
  return (
    <div ref={raiz} className={styles.raiz}>
      {contenido}
      {dialogo?.tipo === 'pago' && (
        <ConfirmarPago
          reserva={dialogo.reserva}
          vencida={Date.parse(dialogo.reserva.venceEn) <= ahora}
          cerrada={!estudio.reservas.some((r) => r.id === dialogo.reserva.id)}
          dudosa={dudosas.includes(dialogo.reserva.id)}
          onDuda={(id, hay) => setDudosas((lista) => [...lista.filter((x) => x !== id), ...(hay ? [id] : [])])}
          confirmar={(id) => fuente.confirmarPago(id)}
          onVendido={(r) => {
            setDialogo(null);
            setAviso(`Venta confirmada: ${r.titulo} para ${r.compradorNombre}.`);
            void releer();
          }}
          onCerrar={() => {
            setDialogo(null);
            void releer();
          }}
        />
      )}
      {live && dialogo?.tipo === 'precio' && (
        <CambiarPrecio
          producto={dialogo.producto}
          guardar={(precio) => accion(() => fuente.actualizarPrecio(dialogo.producto.id, precio))}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {live && dialogo?.tipo === 'agregar' && (
        <AgregarProducto
          disponibles={estudio.catalogo.filter((p) => !enLive.has(p.id))}
          agregar={(id, precio) => accion(() => fuente.agregarProducto(live.id, id, precio))}
          onCerrar={() => setDialogo(null)}
          onCargar={() => setDialogo({ tipo: 'carga', tituloLive: live.titulo })}
        />
      )}
      {dialogo?.tipo === 'carga' && (
        <CargaRapida
          userId={userId}
          alAire={live?.estado === 'en_vivo'}
          stream={camara.falta.video ? null : camara.stream}
          girarCamara={camara.camaras.length > 1 ? camara.girar : undefined}
          servicios={fuente.serviciosCarga}
          obtenerLiveId={async () => {
            if (live) return { ok: true, id: live.id };
            const abierto = await fuente.liveAbierto();
            const salida = abierto ? { ok: true as const, id: abierto.id } : await fuente.crearLive(dialogo.tituloLive.trim());
            if (salida.ok) void releer();
            return salida;
          }}
          mostrar={async (liveId, itemId) => {
            const salida = await fuente.mostrar(liveId, itemId);
            if (salida.ok) void releer();
            return salida;
          }}
          onCreado={() => void releer()}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {live && dialogo?.tipo === 'terminar' && <TerminarLive terminar={() => terminar(live.id)} onCerrar={() => setDialogo(null)} />}
      {live && dialogo?.tipo === 'descartar' && <DescartarLive descartar={() => descartar(live.id)} onCerrar={() => setDialogo(null)} />}
    </div>
  );
}
