import { useId } from 'react';
import { lineaEntrega } from '@/lib/envios/config';
import Link from 'next/link';
import { mensajeModeracion, rutaModerador } from '@/lib/lives/moderadores/modelo';
import { agruparProductosLive } from '@/lib/lives/feed/lista-productos';
import type { Live, ProductoLive, Reserva } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';
import { BotonCompra } from './boton-compra';
import { estadoItem, subastaCerrada } from './estado-item';
import { Hoja } from './hoja';
import styles from './lives-feed.module.css';

type Props = {
  live: Live;
  userId: string | null;
  modera?: boolean;
  reservas: Reserva[];
  ocupados: string[];
  bloqueados: string[];
  ahora: number;
  onCerrar(): void;
  onComprar(item: ProductoLive, abridor: HTMLButtonElement): void;
  onVerPago(reservaId: string): void;
};

export function CatalogoHoja(props: Props) {
  const { live } = props;
  const id = useId();
  const nombre = live.vendedorNombre.split(' ')[0];
  const { ahora, siguientes, yaPasaron } = agruparProductosLive(live);
  const grupos = [
    { titulo: 'Ahora', productos: ahora ? [ahora] : [], vacio: 'Ahora no hay un producto en pantalla.' },
    {
      titulo: 'Próximamente', productos: siguientes, vacio: 'Por ahora no hay más productos en la lista.',
      ayuda: `Recién podés comprar cuando ${nombre} los muestre. En el live no hay pujas.`,
    },
    {
      titulo: 'Ya salieron', productos: yaPasaron, vacio: 'Todavía no salió otro producto.',
      ayuda: 'Todavía podés comprar los que siguen disponibles.',
    },
  ];

  return (
    <Hoja titulo={`Productos de ${nombre}`} etiquetaCerrar="Cerrar productos" onCerrar={props.onCerrar} encabezadoFijo>
      <p className={styles.sr} role="status">{ahora ? `Ahora: ${ahora.titulo}` : 'No hay un producto en pantalla.'}</p>
      {props.modera && <><p role="status">{mensajeModeracion('MODERADOR_NO_PUEDE_COMPRAR')}</p>
        <Link className={`${styles.btn} ${styles.sec}`} href={rutaModerador(live.id)}>Ir a moderar</Link></>}
      {grupos.map(({ titulo, productos, vacio, ayuda }, i) => (
        <section key={titulo} className={styles.grupoCatalogo} aria-labelledby={`${id}-${i}`}>
          <h3 id={`${id}-${i}`}>{titulo}</h3>
          {ayuda && <p className={styles.meta}>{ayuda}</p>}
          {productos.length ? (
            <ul className={styles.productosCatalogo} role="list">
              {productos.map((item) => {
                const { tipo, reserva } = estadoItem(live, item, props);
                const estado = tipo === 'proximamente' ? 'En espera' : tipo === 'mio' ? 'Reservado para vos'
                  : tipo === 'otro' ? 'Reservado' : tipo === 'vendido' ? 'Vendido'
                    : tipo === 'no_disponible' || tipo === 'terminado' ? 'No disponible'
                      : item.pujaMasAlta && !subastaCerrada(item, props.ahora)
                        ? `En subasta · puja más alta ${formatPrecio(item.pujaMasAlta, item.moneda)}`
                        : item === ahora ? item.descripcion || 'En venta' : 'Disponible';
                return (
                  <li key={item.id}>
                    <div className={styles.productoResumen}>
                      {item.foto ? <img className={styles.thumb} src={item.foto} alt="" /> : <span className={styles.thumb} />}
                      <div>
                        <h4>{item.titulo}</h4>
                        <p className={styles.precio}>{formatPrecio(item.precio, item.moneda)}</p>
                        {item.entregas && tipo !== 'vendido' && tipo !== 'terminado' && <p className={`${styles.meta} break-words`}>{lineaEntrega(item.entregas)}</p>}
                        <p className={styles.meta}>{estado}</p>
                      </div>
                    </div>
                    {(tipo === 'mio' || (!props.modera && (tipo === 'venta' || tipo === 'ocupado'))) && (
                      <BotonCompra
                        live={live} item={item} tipo={tipo} reserva={reserva} ahora={props.ahora} anonimo={!props.userId} secundario
                        onComprar={(abridor) => props.onComprar(item, abridor)} onVerPago={props.onVerPago}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <p className={styles.meta}>{vacio}</p>}
        </section>
      ))}
    </Hoja>
  );
}
