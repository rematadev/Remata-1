'use client';

import { ImagePlus, List, Plus, SkipForward } from 'lucide-react';
import type { ComponentProps } from 'react';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { AccionesProducto, estadoProducto, FichaProducto, nadaParaMostrar, secundario } from './lista-productos';
import type { HojaLista } from './lista-productos';
import { Foto } from './foto';
import type { usePaseAutomatico } from './use-pase-automatico';
import styles from './estudio.module.css';

type HojaListaProps = ComponentProps<typeof HojaLista>;
type Props = Pick<HojaListaProps, 'grupos' | 'onEditar' | 'onQuitar' | 'cambiandoPantalla' | 'ahoraMs'> & {
  siguiente: string | undefined;
  /** El siguiente ya salió antes: no quedan nuevos. */
  repite: boolean;
  onPasar(): void;
  onOcultar(): void;
  onLista(boton: HTMLButtonElement): void;
  onAgregar(): void;
  onCargar(): void;
};

/** Va fuera de lo que se desplaza: dura 5 segundos y el vendedor tiene que poder frenarlo. */
export function AvisoPase({ ahora, auto, siguiente }: {
  ahora: HojaListaProps['grupos']['ahora']; auto: ReturnType<typeof usePaseAutomatico>; siguiente: string | undefined;
}) {
  const pase = auto.pase;
  if (ahora?.estado !== 'reservado' || (!pase && siguiente)) return null;
  return (
    <div className={`${styles.aviso} ${styles.bloque} ${styles.pase}`}>
      <p role="status">
        {ahora.compradorNombre ?? 'Un comprador'} reservó {ahora.titulo}.{' '}
        {!siguiente ? 'No quedan productos nuevos.' : pase?.esperando ? 'El pase automático está en pausa.' : 'El siguiente entra en 5 segundos.'}
      </p>
      {pase && !pase.esperando && <span className={styles.cuenta} aria-hidden="true">{pase.segundos} s</span>}
      {pase && (
        <div className={styles.accionesLista}>
          <button type="button" className={secundario} aria-disabled={pase.esperando} onClick={auto.esperar}>
            {pase.esperando ? 'Siguiendo en espera' : 'Esperar'}
          </button>
          {!pase.esperando && <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={auto.pasarYa}>Pasar ya</button>}
        </div>
      )}
    </div>
  );
}

export function ProductosAlAire({ grupos, siguiente, repite, onPasar, onOcultar, onLista, onAgregar, onCargar, ...controles }: Props) {
  const { ahora, siguientes, yaPasaron } = grupos;
  const tira = [
    ...(ahora ? [{ p: ahora, lugar: 'En venta' }] : []),
    ...siguientes.map((p) => ({ p, lugar: 'En lista' })),
    ...yaPasaron.map((p) => ({ p, lugar: 'Sin vender' })),
  ];
  return (
    <>
      <section className={`${styles.bloque} ${styles.tarjetaAhora}`} aria-label="Producto en pantalla">
        <p className="eyebrow">Ahora en pantalla</p>
        {ahora ? (
          <>
            <FichaProducto producto={ahora} estado={estadoProducto(ahora, 'En venta', controles.ahoraMs)} />
            <div className={styles.accionesLista}>
              <AccionesProducto producto={ahora} {...controles} />
              <button type="button" className={secundario} disabled={controles.cambiandoPantalla} onClick={onOcultar}>Ocultar producto</button>
            </div>
          </>
        ) : <p className={styles.meta}>No estás mostrando ningún producto.</p>}
        <div className={styles.sigue}>
          {siguiente ? <p><span className={styles.meta}>Sigue: </span><b>{siguiente}</b>{repite && ' (ya salió y no se vendió)'}</p> : <b>{nadaParaMostrar}</b>}
          <div className={styles.dos}>
            <button type="button" className={`${styles.btn} ${styles.pri}`} aria-disabled={!siguiente || controles.cambiandoPantalla}
              onClick={() => { if (siguiente && !controles.cambiandoPantalla) onPasar(); }}>
              <SkipForward aria-hidden="true" size={18} /> Pasar al siguiente
            </button>
            <button type="button" className={secundario} data-lista-live="" onClick={(e) => onLista(e.currentTarget)}>
              <List aria-hidden="true" size={18} /> Ver lista
            </button>
          </div>
        </div>
      </section>
      <section className={styles.bloque} aria-labelledby="tira">
        <h2 id="tira">Productos del live</h2>
        <div className={styles.accionesLista}>
          <button type="button" className={secundario} onClick={onAgregar}><Plus aria-hidden="true" size={18} /> Agregar</button>
          <button type="button" className={secundario} onClick={onCargar}><ImagePlus aria-hidden="true" size={18} /> Cargar nuevo</button>
        </div>
        {tira.length ? (
          <ul className={styles.tira} aria-label="Tira de productos del live" tabIndex={0}>
            {tira.map(({ p, lugar }) => (
              <li key={p.id} aria-current={p.id === ahora?.id ? 'true' : undefined}>
                <Foto src={p.foto} />
                <b className={styles.recorte} title={p.titulo}>{p.titulo}</b>
                <span>{formatPrecioCentavos(p.precio, p.moneda)}</span>
                <span className={styles.meta}>{p.id === ahora?.id && 'Ahora · '}{estadoProducto(p, lugar, controles.ahoraMs)}</span>
              </li>
            ))}
          </ul>
        ) : <p className={styles.meta}>Sin productos</p>}
      </section>
    </>
  );
}
