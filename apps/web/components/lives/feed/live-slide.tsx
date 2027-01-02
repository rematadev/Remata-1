'use client';

import Link from 'next/link';
import { lineaEntrega } from '@/lib/envios/config';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Route } from 'next';
import { ArrowLeft, Check, ChevronDown, ChevronUp, Eye, Flag, MessageSquareOff, Search, Share2, ShoppingBag, Volume2, VolumeX } from 'lucide-react';
import { BotonDenunciar } from '@/components/denuncias/denunciar';
import { ModerarLive } from '@/components/moderacion/moderar-live';
import { mensajeModeracion, rutaModerador } from '@/lib/lives/moderadores/modelo';
import type { CrearReproductor } from '@/lib/lives/feed/reproductor';
import { formatoCuenta } from '@/lib/lives/feed/reloj';
import type { Live, Mensaje, ProductoLive, Reserva } from '@/lib/lives/feed/types';
import { sinEscribir, type Silencio } from '@/lib/moderacion/silencio';
import { formatPrecio } from '@/lib/subastas/format';
import { BotonCompra } from './boton-compra';
import { FormChat, ListaChat } from './chat';
import { estadoItem, subastaCerrada } from './estado-item';
import { PagosPendientes } from './pagos-pendientes';
import { SesionCerrada } from './sesion-cerrada';
import { useSilencio } from './use-silencio';
import { Video } from './video';
import { VerificadoBadge } from '@/components/identidad/verificado-badge';
import { FotoPerfil } from '@/components/ui/foto-perfil';
import { VistaAbierta } from '@/components/vistas/vista-abierta';
import { iniciales } from '../mensaje-chat';
import styles from './lives-feed.module.css';

export type SlideProps = {
  live: Live;
  activo: boolean;
  primero: boolean;
  ultimo: boolean;
  userId: string | null;
  modera?: boolean;
  propios: string[];
  ahora: number;
  mensajes: Mensaje[];
  reservas: Reserva[];
  ocupados: string[];
  bloqueados: string[];
  aviso: ReactNode;
  conSonido: boolean;
  crearReproductor: CrearReproductor;
  onSonido(activar: boolean): void;
  onIr(paso: 1 | -1): void;
  onCompartir(): void;
  onComprar(item: ProductoLive, abridor: HTMLButtonElement): void;
  onVerPago(reservaId: string): void;
  onVerPagos(): void;
  sesionPerdida: boolean;
  onCatalogo(): void;
  /** Devuelve el silencio cuando la base no dejó escribir por eso. */
  onEnviar(texto: string): Promise<boolean | Silencio>;
  leerSilencio(): Promise<Silencio | null>;
  onModerado(): void;
  onBuscar(texto: string, abridor: HTMLButtonElement): void;
};


export function LiveSlide(props: SlideProps) {
  const { live, activo, userId, ahora, reservas, conSonido } = props;
  const item = live.productos.find((p) => p.id === live.productoMostradoId);
  const estado = item && estadoItem(live, item, props);
  const terminado = live.estado !== 'en_vivo';
  const ficha = useRef<HTMLElement>(null);
  const fichaTeniaFoco = useRef(false);
  const itemId = item?.id;
  const toque = useRef({ activo, itemId, esperaHasta: 0 });
  const conChat = activo && !!userId && !terminado;
  const silencio = useSilencio(props.leerSilencio, conChat, ahora);

  const enviar = async (texto: string) => {
    const salida = await props.onEnviar(texto);
    if (typeof salida === 'object') { silencio.poner(salida); return false; }
    if (salida) silencio.olvidar();
    return salida;
  };

  useLayoutEffect(() => {
    const anterior = toque.current;
    let esperaHasta = anterior.esperaHasta;
    // Evita comprar el siguiente con un toque destinado al producto que acaba de salir.
    if (!activo || !anterior.activo) esperaHasta = 0;
    else if (itemId && itemId !== anterior.itemId) esperaHasta = performance.now() + 700;
    toque.current = { activo, itemId, esperaHasta };
  }, [activo, itemId]);

  useEffect(() => {
    if (activo && fichaTeniaFoco.current && document.activeElement === document.body) ficha.current?.focus({ preventScroll: true });
  }, [activo, item?.id, estado?.tipo]);

  const detalle = () => {
    if (!item || !estado) return '';
    if (estado.tipo === 'proximamente') return 'En espera';
    if (estado.tipo === 'mio') return 'Reservado para vos';
    if (estado.tipo === 'vendido') return estado.reserva ? 'Comprado por vos' : 'Vendido';
    if (estado.tipo === 'otro') {
      const resta = item.venceEn ? `: ${formatoCuenta(Date.parse(item.venceEn) - ahora)}` : '';
      return `${item.compradorNombre ?? 'Otra persona'} lo está pagando${resta}`;
    }
    if (subastaCerrada(item, ahora)) return item.pujaMasAlta ? 'La subasta ya terminó' : 'Ya no está disponible';
    if (estado.tipo === 'no_disponible') return 'Para volver a comprarlo, pedíselo a quien vende';
    return item.pujaMasAlta ? `En subasta · puja más alta ${formatPrecio(item.pujaMasAlta, item.moneda)}` : item.descripcion || item.detalle;
  };

  return (
    <section className={styles.live} aria-label={`Live de ${live.vendedorNombre}`} inert={!activo}>
      {live.poster && (
        <img className={styles.escena} src={live.poster} alt={item ? `${live.vendedorNombre} muestra ${item.titulo}` : ''} />
      )}
      {activo && !terminado && (
        <Video
          url={live.playbackUrl}
          silenciado={!conSonido}
          crearReproductor={props.crearReproductor}
          onSonidoBloqueado={() => props.onSonido(false)}
        />
      )}
      {activo && !terminado && <VistaAbierta tipo="live" id={live.id} />}
      <div className={styles.sombra} />

      <header className={styles.top}>
        <span className={styles.avatar} aria-hidden="true"><FotoPerfil ruta={live.vendedorFoto}>{iniciales(live.vendedorNombre)}</FotoPerfil></span>
        <div className={styles.quien}>
          <h2>{live.vendedorNombre}</h2>
          {(live.vendedorVerificado || live.zona) && (
            <div className={styles.datos}>
              {live.vendedorVerificado && <VerificadoBadge variante="tocable" />}
              {live.zona && <p>{live.zona}</p>}
            </div>
          )}
        </div>
        <span className={terminado ? styles.pill : styles.vivo}>{terminado ? 'Terminado' : 'En vivo'}</span>
        {!terminado && live.espectadores !== undefined && (
          <span className={styles.pill}>
            <Eye aria-hidden="true" size={16} />
            <span className={styles.sr}>Viendo ahora: </span>
            {live.espectadores}
          </span>
        )}
      </header>

      <Link className={styles.salir} href={'/' as Route} aria-label="Volver a Remata">
        <ArrowLeft aria-hidden="true" size={21} /><span aria-hidden="true">Remata</span>
      </Link>

      <div className={styles.lado}>
        <button type="button" className={styles.ico} aria-label="Buscar lives" onClick={(e) => props.onBuscar('', e.currentTarget)}>
          <Search aria-hidden="true" size={21} />
        </button>
        <button type="button" className={styles.ico} aria-label={conSonido ? 'Silenciar' : 'Activar sonido'} onClick={() => props.onSonido(!conSonido)}>
          {conSonido ? <Volume2 aria-hidden="true" size={21} /> : <VolumeX aria-hidden="true" size={21} />}
        </button>
        <button type="button" className={styles.ico} aria-label="Compartir" onClick={props.onCompartir}>
          <Share2 aria-hidden="true" size={21} />
        </button>
        {userId !== live.vendedorId && (
          <BotonDenunciar tipo="live" id={live.id} titulo={live.vendedorNombre} detalle={terminado ? 'Terminado' : 'En vivo ahora'}
            volver={`/lives/${live.id}`} className={styles.ico} etiqueta="Denunciar este live">
            <Flag aria-hidden="true" size={21} />
          </BotonDenunciar>
        )}
        <button type="button" className={styles.ico} aria-label="Live anterior" disabled={props.primero} onClick={() => props.onIr(-1)}>
          <ChevronUp aria-hidden="true" size={23} />
        </button>
        <button type="button" className={styles.ico} aria-label="Live siguiente" disabled={props.ultimo} onClick={() => props.onIr(1)}>
          <ChevronDown aria-hidden="true" size={23} />
        </button>
      </div>

      {terminado && (
        <div className={styles.estadoVideo}>
          <p className={styles.final}>El live terminó</p>
          {!props.ultimo && (
            <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => props.onIr(1)}>Ver el siguiente</button>
          )}
        </div>
      )}

      <div className={styles.pie}>
        {/* Va primero: si falta alto se achica el chat y no se corre la compra. */}
        {!!live.tags?.length && (
          <ul className={styles.tags} aria-label="Tags del live">
            {live.tags.map((tag) => (
              <li key={tag}>
                <button type="button" className={styles.tag} aria-label={`Buscar lives con el tag ${tag}`} onClick={(e) => props.onBuscar(tag, e.currentTarget)}>
                  <span>#{tag}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {activo && !terminado && userId && userId !== live.vendedorId && (
          <ModerarLive live={live} onCambio={props.onModerado} className={styles.moderar}
            mensajes={props.mensajes.filter((m) => !live.mensajesOcultos.includes(m.id) && !props.propios.includes(m.id))} />
        )}
        <ListaChat live={live} mensajes={props.mensajes} propios={props.propios} activo={activo} userId={userId} />
        {activo && props.sesionPerdida && <SesionCerrada destino={`/lives/${live.id}`} />}
        {activo && props.aviso && <p className={styles.toast} role="status">{props.aviso}</p>}
        {props.modera && <section className={styles.toast} aria-label="Ayudás en este live">
          <p role="status">{mensajeModeracion('MODERADOR_NO_PUEDE_COMPRAR')}</p>
          <Link className={`${styles.btn} ${styles.sec}`} href={rutaModerador(live.id)}>Ir a moderar</Link>
        </section>}
        <PagosPendientes reservas={reservas} excepto={item?.id} ahora={ahora} onVerPago={props.onVerPago} onVerTodos={props.onVerPagos} />
        {conChat && (
          <div role="status" className={silencio.silencio || silencio.volvio ? styles.silencio : styles.sr}>
            {silencio.silencio ? (
              <>
                <b><MessageSquareOff aria-hidden="true" size={20} />{sinEscribir(silencio.silencio.hasta, ahora)}</b>
                {silencio.silencio.motivo && <span>Motivo: “{silencio.silencio.motivo}”</span>}
                <span className={styles.meta}>Podés seguir mirando y comprando.</span>
              </>
            ) : silencio.volvio && <b><Check aria-hidden="true" size={20} />Ya podés volver a escribir.</b>}
          </div>
        )}
        <section
          ref={ficha} className={styles.prod} aria-labelledby={`ahora-${live.id}`} tabIndex={-1}
          onFocus={() => { fichaTeniaFoco.current = true; }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) fichaTeniaFoco.current = false; }}
        >
          <p className={styles.ahora} id={`ahora-${live.id}`}>{terminado ? 'Último en pantalla' : 'Ahora en pantalla'}</p>
          {item && estado ? (
            <>
              <div className={styles.productoResumen}>
                {item.foto ? <img className={styles.thumb} src={item.foto} alt="" /> : <span className={styles.thumb} />}
                <div>
                  <h3>{item.titulo}</h3>
                  <p className={styles.precio}>{formatPrecio(item.precio, item.moneda)}</p>
                  {item.entregas && estado.tipo !== 'vendido' && estado.tipo !== 'terminado' && <p className={`${styles.meta} break-words`}>{lineaEntrega(item.entregas)}</p>}
                  <p className={styles.meta}>{detalle()}</p>
                </div>
              </div>
              {(!props.modera || estado.tipo === 'mio') && <BotonCompra
                key={item.id}
                live={live} item={item} tipo={estado.tipo} reserva={estado.reserva} ahora={ahora} anonimo={!userId}
                ignorarToque={() => performance.now() < toque.current.esperaHasta}
                onComprar={(abridor) => props.onComprar(item, abridor)} onVerPago={props.onVerPago}
              />}
              {estado.tipo === 'venta' && !props.modera && <p className={styles.meta}>Compra directa · 15 min para pagar la reserva.</p>}
            </>
          ) : (
            <>
              <p>{terminado ? 'Ya no hay productos en pantalla.' : 'No hay un producto en pantalla.'}</p>
              {!terminado && <p className={styles.meta}>Abrí Productos para ver qué sigue disponible.</p>}
            </>
          )}
          {activo && !terminado && <p className={styles.sr} role="status">{item ? `Ahora: ${item.titulo}` : 'No hay un producto en pantalla.'}</p>}
        </section>
        <FormChat live={live} userId={userId} silenciado={!!silencio.silencio} onEnviar={enviar}>
          <button type="button" className={`${styles.btn} ${styles.sec}`} data-catalogo="" onClick={props.onCatalogo}>
            <ShoppingBag aria-hidden="true" size={20} />
            Productos
          </button>
        </FormChat>
      </div>
    </section>
  );
}
