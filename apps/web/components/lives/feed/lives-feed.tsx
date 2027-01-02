'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { BuscarLives } from '@/components/lives/buscar/buscar-lives';
import { MisAyudas, useCompraModeracion } from '@/components/lives/moderadores/dirigidas';
import { crearFuenteModeracion, type FuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { crearModeracionMock, guardarMensajeCompradorMock, livesModeracionMock, mensajesModeracionMock, moderaMock, observarModeracionMock, ocultosModeracionMock } from '@/lib/lives/moderadores/mock';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { crearFuenteMock } from '@/lib/lives/feed/fuente-mock';
import { crearFuenteSupabase, type ClienteLives } from '@/lib/lives/feed/fuente-supabase';
import { crearReloj, sincronizarConServidor, type Reloj } from '@/lib/lives/feed/reloj';
import { crearReproductor as reproductorReal, type CrearReproductor } from '@/lib/lives/feed/reproductor';
import type { FuenteLives, Live, ProductoLive } from '@/lib/lives/feed/types';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { CatalogoHoja } from './catalogo-hoja';
import { LiveSlide } from './live-slide';
import { NovedadPago, useNovedadPago } from './novedad-pago';
import { PagoHoja } from './pago-hoja';
import { PagoQrHoja } from './pago-qr-hoja';
import { ListaPagos, PagosPendientes } from './pagos-pendientes';
import { SesionCerrada } from './sesion-cerrada';
import { useFeed } from './use-feed';
import styles from './lives-feed.module.css';

type Props = {
  userId: string | null;
  primeroId?: string;
  /** Hora del servidor al generar la página: la primera referencia del reloj. */
  ahoraServidor: number;
  fuente?: FuenteLives;
  reloj?: Reloj;
  crearReproductor?: CrearReproductor;
  sincronizarReloj?: (reloj: Reloj) => Promise<void>;
};

/** Sin Supabase hay datos de muestra, pero nunca en producción. */
function fuenteDelNavegador(userId: string | null): FuenteLives | null {
  const cliente = createBrowserSupabaseClient();
  if (cliente) return crearFuenteSupabase(cliente as unknown as ClienteLives, userId);
  // En desarrollo, /lives?pagos=qr|falla|vence|tarde muestra el pago con QR con datos de muestra.
  const pedido = new URLSearchParams(window.location.search).get('pagos');
  const pagos = (['qr', 'falla', 'vence', 'tarde'] as const).find((e) => e === pedido);
  return process.env.NODE_ENV === 'production' ? null : crearFuenteMock({ almacen: window.sessionStorage, pagos, moderacion: {
    modera: moderaMock, mensajes: mensajesModeracionMock, lives: livesModeracionMock, observar: observarModeracionMock,
    ocultos: ocultosModeracionMock, guardarMensaje: guardarMensajeCompradorMock,
  } });
}

export function LivesFeed({
  userId, primeroId, ahoraServidor, fuente: fuenteDada, reloj: relojDado,
  crearReproductor = reproductorReal, sincronizarReloj = sincronizarConServidor,
}: Props) {
  const [reloj] = useState(() => relojDado ?? crearReloj());
  const [fuente, setFuente] = useState<FuenteLives | null>(fuenteDada ?? null);
  const [moderacion, setModeracion] = useState<FuenteModeracion | null>(null);
  const [sinFuente, setSinFuente] = useState(false);
  const feed = useFeed(fuente, reloj, primeroId, userId);
  const [conSonido, setConSonido] = useState(false);
  const [catalogoId, setCatalogoId] = useState<string | null>(null);
  const [listaPagos, setListaPagos] = useState(false);
  /** Texto con el que abre el buscador; null si está cerrado. */
  const [busqueda, setBusqueda] = useState<string | null>(null);
  const abridorBusqueda = useRef<HTMLElement | null>(null);
  const principal = useRef<HTMLButtonElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const finScroll = useRef<ReturnType<typeof setTimeout>>(undefined);
  const abridorPago = useRef<HTMLElement | null>(null);
  const { lives, indice, setIndice, setAviso, aviso } = feed;
  const total = lives?.length ?? 0;
  const activo = lives?.[Math.min(indice, total - 1)];
  const ahora = reloj.ahora();
  const modera = useCompraModeracion(moderacion, activo?.estado === 'en_vivo' ? activo.id : undefined);
  const { bloqueoModerador, setBloqueoModerador } = feed;
  useEffect(() => {
    if (!bloqueoModerador) return;
    if (modera) { setBloqueoModerador(null); return; }
    const reloj = setTimeout(() => setBloqueoModerador(null), 10_000);
    return () => clearTimeout(reloj);
  }, [modera, bloqueoModerador, setBloqueoModerador]);

  useEffect(() => {
    if (fuenteDada) return;
    const creada = fuenteDelNavegador(userId);
    setFuente(creada);
    setSinFuente(!creada);
  }, [fuenteDada, userId]);

  const reservasRef = useRef(feed.reservas);
  reservasRef.current = feed.reservas;
  useEffect(() => {
    if (fuenteDada || feed.sesionPerdida) { setModeracion(null); return; }
    const cliente = createBrowserSupabaseClient();
    if (cliente && userId) setModeracion(crearFuenteModeracion(cliente, userId));
    else if (!cliente && process.env.NODE_ENV !== 'production') setModeracion(crearModeracionMock(false, (id) => reservasRef.current.some((r) => r.liveId === id && r.estado === 'abierta')));
  }, [fuenteDada, feed.sesionPerdida, userId]);

  useEffect(() => {
    reloj.ajustar(ahoraServidor);
    const sincronizar = () => void sincronizarReloj(reloj);
    sincronizar();
    const alVolver = () => document.visibilityState === 'visible' && sincronizar();
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
    // Solo al montar: después manda la hora consultada al servidor.
  }, [reloj]);

  useEffect(() => {
    if (!aviso) return;
    const espera = setTimeout(() => setAviso(''), 10_000);
    return () => clearTimeout(espera);
  }, [aviso, setAviso]);

  // La URL sigue al live visible: recargar o ingresar vuelve al mismo.
  useEffect(() => {
    if (activo?.id) window.history.replaceState(window.history.state, '', `/lives/${activo.id}`);
  }, [activo?.id]);

  // Con el foco en el contenedor, las flechas desplazan el feed de forma nativa.
  useEffect(() => {
    if (total && document.activeElement === document.body) contenedor.current?.focus({ preventScroll: true });
  }, [total, indice]);

  function irA(destino: number) {
    const siguiente = Math.max(0, Math.min(total - 1, destino));
    if (siguiente === indice) return;
    const caja = contenedor.current;
    if (caja?.contains(document.activeElement)) caja.focus({ preventScroll: true });
    setIndice(siguiente);
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    caja?.scrollTo?.({ top: siguiente * caja.clientHeight, behavior: quieto ? 'auto' : 'smooth' });
  }

  function alDeslizar() {
    clearTimeout(finScroll.current);
    finScroll.current = setTimeout(() => {
      const caja = contenedor.current;
      if (caja?.clientHeight) setIndice(Math.round(caja.scrollTop / caja.clientHeight));
    }, 100);
  }

  async function compartir() {
    if (!activo) return;
    const url = `${window.location.origin}/lives/${activo.id}`;
    try {
      if (navigator.share) await navigator.share({ title: activo.titulo, url });
      else {
        await navigator.clipboard.writeText(url);
        setAviso('Copiamos el enlace del live.');
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setAviso('No pudimos compartir el live.');
    }
  }

  const catalogo = lives?.find((l) => l.id === catalogoId);
  // Con QR la hoja sigue abierta para mostrar cómo terminó el pago.
  const conHoja = feed.pagos ? ['abierta', 'vencida', 'pagada'] : ['abierta'];
  const pago = feed.reservas.find((r) => r.id === feed.pagoId && conHoja.includes(r.estado));
  const { novedad, cerrar: cerrarNovedad } = useNovedadPago(feed.pagos, pago?.id ?? null);
  const hayPendientes = feed.reservas.some((r) => r.estado === 'abierta');
  useEffect(() => {
    if (!hayPendientes) setListaPagos(false);
  }, [hayPendientes]);

  function comprar(live: Live, item: ProductoLive, abridor: HTMLButtonElement) {
    if (!feed.usuario || !item.salioEn) return;
    abridorPago.current = abridor;
    void feed.comprar(live, { ...item });
  }

  function buscar(texto: string, abridor: HTMLElement) {
    abridorBusqueda.current = abridor;
    setBusqueda(texto);
  }

  // Se anota antes de que el botón se deshabilite o desaparezca.
  const recordarAbridor = () => {
    abridorPago.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  const verPago = (reservaId: string) => {
    recordarAbridor();
    feed.setPagoId(reservaId);
  };
  const verPagos = () => {
    recordarAbridor();
    setListaPagos(true);
  };
  // La pantalla sin lives no tiene feed: ahí el foco va a su botón principal.
  const botonDePago = (reservaId?: string) =>
    document.querySelector<HTMLElement>(`.${styles.live}:not([inert]) [data-pago~="${reservaId}"]`) ??
    document.querySelector<HTMLElement>(`[data-pago~="${reservaId}"]`) ??
    contenedor.current ??
    principal.current;

  const { avisoDestino } = feed;
  const productosDe = typeof avisoDestino === 'object' && lives?.some((l) => l.id === avisoDestino.productosDe) ? avisoDestino.productosDe : null;
  const avisoVisible: ReactNode = avisoDestino === 'compras' ? (
    <Link className={styles.irAviso} href={'/mis-ordenes' as Route}>{aviso} <span>Ir a Mis pujas</span></Link>
  ) : productosDe ? (
    <button type="button" className={styles.irAviso} onClick={() => { setAviso(''); setCatalogoId(productosDe); }}>{aviso} <span>Ver los productos</span></button>
  ) : aviso;

  const vacio = (titulo: string, texto: string, boton: string, alTocar: () => void = feed.reintentar, conBuscador = false) => (
    <div className={styles.vacio}>
      <h2>{titulo}</h2>
      <p>{texto}</p>
      {feed.sesionPerdida && <SesionCerrada destino="/lives" />}
      {aviso && <p className={styles.toast} role="status">{avisoVisible}</p>}
      <PagosPendientes reservas={feed.reservas} ahora={ahora} onVerPago={verPago} onVerTodos={verPagos} />
      <button ref={principal} type="button" className={`${styles.btn} ${styles.pri}`} onClick={alTocar}>{boton}</button>
      {conBuscador && (
        <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={(e) => buscar('', e.currentTarget)}>Buscar lives</button>
      )}
      <Link className={`${styles.btn} ${styles.sec}`} href={'/subastas' as Route}>Ver subastas</Link>
    </div>
  );

  const completa = total > 0 || (!lives && !sinFuente && !feed.errorCarga);

  return (
    // Sin un live para ver no hace falta la pantalla completa: queda el menú de Remata.
    <main className={styles.pantalla} data-lives-feed={completa ? '' : undefined}>
      <div className={styles.app}>
        <h1 className={styles.sr}>Lives de Remata</h1>
        {moderacion && <MisAyudas fuente={moderacion} />}
        {sinFuente ? (
          vacio('Los lives no están disponibles.', 'Probá de nuevo en unos minutos.', 'Reintentar', () => window.location.reload())
        ) : feed.errorCarga ? (
          vacio('No pudimos cargar los lives.', 'Revisá tu conexión e intentá de nuevo.', 'Reintentar')
        ) : !lives ? (
          <div className={styles.vacio} role="status">
            <span className={styles.giro} aria-hidden="true" />
            <p>Cargando lives…</p>
          </div>
        ) : total === 0 && feed.restringida ? (
          vacio('Tu cuenta no puede usar lives', 'Mientras esté restringida no podés ver, comprar ni chatear en lives.', 'Actualizar')
        ) : total === 0 ? (
          vacio('No hay lives ahora', 'Cuando alguien salga en vivo, aparece acá.', 'Actualizar', feed.reintentar, true)
        ) : (
          <div
            key={feed.tanda}
            ref={contenedor}
            className={styles.feed}
            tabIndex={0}
            aria-label="Lives. Deslizá hacia arriba para ver el siguiente"
            onScroll={alDeslizar}
          >
            {lives.map((live, i) => (
              <LiveSlide
                key={live.id}
                live={live}
                activo={live.id === activo?.id}
                primero={i === 0}
                ultimo={i === total - 1}
                userId={feed.usuario}
                modera={activo?.id === live.id && live.estado === 'en_vivo' && (modera || bloqueoModerador === live.id)}
                sesionPerdida={feed.sesionPerdida}
                onVerPagos={verPagos}
                propios={feed.propios}
                ahora={ahora}
                mensajes={feed.mensajes[live.id] ?? []}
                reservas={feed.reservas}
                ocupados={feed.ocupados}
                bloqueados={feed.bloqueados}
                aviso={avisoVisible}
                conSonido={conSonido}
                crearReproductor={crearReproductor}
                onSonido={setConSonido}
                onIr={(paso) => irA(i + paso)}
                onCompartir={compartir}
                onComprar={(item, abridor) => comprar(live, item, abridor)}
                onVerPago={verPago}
                onCatalogo={() => setCatalogoId(live.id)}
                onEnviar={(texto) => feed.enviar(live.id, texto)}
                leerSilencio={() => feed.silencio(live.id)}
                onModerado={() => void feed.refrescar(live.id)}
                onBuscar={buscar}
              />
            ))}
          </div>
        )}
        {busqueda !== null && fuente && !pago && (
          <BuscarLives
            inicial={busqueda}
            buscar={fuente.buscar}
            onElegir={feed.abrir}
            onCerrar={() => setBusqueda(null)}
            abridor={abridorBusqueda.current}
            alternativa={() => contenedor.current ?? principal.current}
          />
        )}
        {catalogo && !pago && (
          <CatalogoHoja
            live={catalogo}
            modera={activo?.id === catalogo.id && catalogo.estado === 'en_vivo' && (modera || bloqueoModerador === catalogo.id)}
            userId={feed.usuario}
            reservas={feed.reservas}
            ocupados={feed.ocupados}
            bloqueados={feed.bloqueados}
            ahora={ahora}
            onCerrar={() => setCatalogoId(null)}
            onComprar={(item, abridor) => {
              setCatalogoId(null);
              comprar(catalogo, item, abridor);
            }}
            onVerPago={(id) => {
              setCatalogoId(null);
              verPago(id);
            }}
          />
        )}
        {listaPagos && hayPendientes && !pago && (
          <ListaPagos
            reservas={feed.reservas}
            ahora={ahora}
            onCerrar={() => setListaPagos(false)}
            onVerPago={(id) => {
              setListaPagos(false);
              feed.setPagoId(id);
            }}
            abridor={abridorPago.current}
            alternativa={() => botonDePago()}
          />
        )}
        {novedad && feed.pagos && !pago && (
          <NovedadPago
            key={novedad.id}
            pago={novedad}
            pagos={feed.pagos}
            reserva={feed.reservas.find((r) => r.id === novedad.reservaId)}
            ahora={reloj.ahora}
            onCerrar={() => cerrarNovedad(novedad)}
          />
        )}
        {pago && fuente && feed.pagos && (
          <PagoQrHoja
            key={pago.id}
            reserva={pago}
            pagos={feed.pagos}
            ahora={reloj.ahora}
            onCerrar={() => feed.setPagoId(null)}
            onLiberar={() => fuente.liberar(pago.id)}
            accion={feed.accion}
            onCambio={() => void feed.recargarReservas()}
            abridor={abridorPago.current}
            alternativa={() => botonDePago(pago.id)}
          />
        )}
        {pago && fuente && !feed.pagos && (
          <PagoHoja
            key={pago.id}
            reserva={pago}
            ahora={ahora}
            onCerrar={() => feed.setPagoId(null)}
            onReportar={() => fuente.reportarPago(pago.id)}
            onLiberar={() => fuente.liberar(pago.id)}
            accion={feed.accion}
            abridor={abridorPago.current}
            alternativa={() => botonDePago(pago.id)}
          />
        )}
      </div>
    </main>
  );
}
