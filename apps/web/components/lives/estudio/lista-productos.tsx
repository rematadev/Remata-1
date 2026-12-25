'use client';

import { useLayoutEffect, useRef } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Hoja } from '@/components/lives/feed/hoja';
import type { ProductoLive } from '@/lib/lives/feed/types';
import type { agruparProductosLive } from '@/lib/lives/feed/lista-productos';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { Foto } from './foto';
import styles from './estudio.module.css';

export const secundario = `${styles.btn} ${styles.sec}`;
export const sinProductos = 'No quedan productos en la lista.';
export const vendible = (p: ProductoLive, ahora: number) => p.estado === 'disponible' && !p.noDisponible &&
  (!p.subastaCierraEn || Date.parse(p.subastaCierraEn) > ahora) && (p.pujaMasAlta === null || p.precio > p.pujaMasAlta);

type Controles = {
  onEditar(producto: ProductoLive): void;
  onQuitar(producto: ProductoLive): void;
  onMostrar?(id: string): Promise<boolean>;
  cambiandoPantalla?: boolean;
  ahoraMs: number;
};

type Orden = Controles & {
  onMover(producto: ProductoLive, paso: -1 | 1): void;
  ordenando: boolean;
};

export function FichaProducto({ producto: p, estado, posicion, etiqueta }: {
  producto: ProductoLive; estado?: string; posicion?: number; etiqueta?: string;
}) {
  const puja = p.pujaMasAlta === null ? null : formatPrecioCentavos(p.pujaMasAlta, p.moneda);
  return (
    <div className={styles.ahora}>
      {posicion !== undefined && <span className={styles.numero} aria-hidden="true">{posicion}</span>}
      <Foto src={p.foto} />
      <div>
        <b>{p.titulo}</b>
        <div className={styles.precioFila}>
          <span className={styles.precio}>{formatPrecioCentavos(p.precio, p.moneda)}</span>
          {etiqueta && <span className={styles.etiqueta}>{etiqueta}</span>}
        </div>
        <p className={styles.meta}>{estado ? `${estado} · ` : ''}{p.estado === 'reservado' && puja ? 'Subasta en pausa' :
          puja ? `En subasta · puja más alta ${puja}` : p.detalle}</p>
      </div>
    </div>
  );
}

export const estadoProducto = (p: ProductoLive, lugar: string, ahora: number) =>
  p.estado === 'vendido' ? 'Vendido' : p.estado === 'reservado' ? 'Reservado' : vendible(p, ahora) ? lugar : 'No disponible';

export function AccionesProducto({ producto: p, onEditar, onQuitar, onMostrar, cambiandoPantalla, ahoraMs, pasado }: Controles & {
  producto: ProductoLive; pasado?: boolean;
}) {
  if (p.estado !== 'disponible') return null;
  return (
    <>
      {onMostrar && vendible(p, ahoraMs) && (
        <button type="button" className={secundario} aria-label={`${pasado ? 'Volver a mostrar' : 'Mostrar'} ${p.titulo}`}
          disabled={cambiandoPantalla} onClick={() => void onMostrar(p.id)}>
          {pasado ? 'Volver a mostrar' : 'Mostrar'}
        </button>
      )}
      <button type="button" className={secundario} aria-label={`Editar ${p.titulo}`} onClick={() => onEditar(p)}>Editar</button>
      <button type="button" className={secundario} aria-label={`Quitar ${p.titulo} de la lista`} onClick={() => onQuitar(p)}>Quitar</button>
    </>
  );
}

export function ListaOrdenable({ productos, primera, ordenando, onMover, ...controles }: Orden & { productos: ProductoLive[]; primera: string }) {
  const foco = useRef<HTMLButtonElement | null>(null);
  const posiciones = productos.map((p) => p.id).join(',');
  const primero = productos.find((p) => vendible(p, controles.ahoraMs));
  useLayoutEffect(() => {
    if (!ordenando && foco.current) {
      const boton = foco.current;
      foco.current = null;
      if (boton.isConnected && document.activeElement === document.body) boton.focus({ preventScroll: true });
      if (document.activeElement === boton) boton.scrollIntoView?.({ block: 'nearest' });
    }
  }, [ordenando, posiciones]);
  return (
    <ol className={styles.lista} aria-label="Orden de salida" role="list">
      {productos.map((p, i) => (
        <li key={p.id} className={styles.producto}>
          <FichaProducto producto={p} posicion={i + 1} etiqueta={p.id === primero?.id ? primera : undefined}
            estado={estadoProducto(p, 'En lista', controles.ahoraMs)} />
          <div className={styles.accionesLista}>
            {([-1, 1] as const).map((paso) => {
              const bloqueado = ordenando || i + paso < 0 || i + paso >= productos.length;
              return (
                <button type="button" key={paso} className={`${secundario} ${styles.flecha}`}
                  aria-label={`${paso === -1 ? 'Subir' : 'Bajar'} ${p.titulo}`} aria-disabled={bloqueado}
                  onClick={(e) => {
                    if (bloqueado) return;
                    foco.current = e.currentTarget;
                    onMover(p, paso);
                  }}>
                  {paso === -1 ? <ChevronUp aria-hidden="true" size={20} /> : <ChevronDown aria-hidden="true" size={20} />}
                </button>
              );
            })}
            <AccionesProducto producto={p} {...controles} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HojaLista({ grupos, onCerrar, abridor, feedback, pie, ...controles }: Orden & {
  grupos: ReturnType<typeof agruparProductosLive>; onCerrar(): void; abridor: HTMLElement | null; feedback: React.ReactNode; pie: React.ReactNode;
}) {
  const { ahora, siguientes, yaPasaron } = grupos;
  return (
    <Hoja titulo="Lista del live" etiquetaCerrar="Cerrar lista" encabezadoFijo abridor={abridor} onCerrar={onCerrar}>
      {feedback}
      <section className={styles.bloque} aria-label="Ahora">
        <h3>Ahora</h3>
        {ahora ? <FichaProducto producto={ahora} estado={estadoProducto(ahora, 'En venta', controles.ahoraMs)} /> :
          <p className={styles.meta}>No estás mostrando ningún producto.</p>}
      </section>
      <section className={styles.bloque} aria-label="Siguientes">
        <div className={styles.encabezado}><h3>Siguientes</h3><span className={styles.meta}>{siguientes.length} en lista</span></div>
        {siguientes.length ? <ListaOrdenable productos={siguientes} primera="Sigue" {...controles} /> :
          <p className={styles.meta}>{sinProductos} Podés agregar más desde el estudio.</p>}
      </section>
      <section className={styles.bloque} aria-label="Ya pasaron">
        <h3>Ya pasaron</h3>
        <p className={styles.meta}>Los reservados o vendidos no se pueden cambiar ni volver a mostrar.</p>
        {yaPasaron.length ? <ul className={styles.lista}>
          {yaPasaron.map((p) => (
            <li key={p.id} className={styles.producto}>
              <FichaProducto producto={p} estado={estadoProducto(p, 'Sin vender', controles.ahoraMs)} />
              {p.estado === 'disponible' && <div className={styles.accionesLista}><AccionesProducto producto={p} pasado {...controles} /></div>}
            </li>
          ))}
        </ul> : <p className={styles.meta}>Todavía no pasó ningún producto.</p>}
      </section>
      {pie}
    </Hoja>
  );
}
