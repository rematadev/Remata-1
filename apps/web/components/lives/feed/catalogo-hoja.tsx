import type { Live, ProductoLive, Reserva } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';
import { BotonCompra } from './boton-compra';
import { estadoItem, subastaCerrada } from './estado-item';
import { Hoja } from './hoja';
import styles from './lives-feed.module.css';

const ETIQUETAS = { disponible: 'Disponible', reservado: 'Reservado', vendido: 'Vendido' } as const;

type Props = {
  live: Live;
  userId: string | null;
  reservas: Reserva[];
  ocupados: string[];
  bloqueados: string[];
  ahora: number;
  onCerrar(): void;
  onComprar(item: ProductoLive): void;
  onVerPago(reservaId: string): void;
};

export function CatalogoHoja(props: Props) {
  const { live } = props;
  return (
    <Hoja
      titulo={`Productos de ${live.vendedorNombre.split(' ')[0]}`}
      bajada="El precio puede cambiar durante el live."
      etiquetaCerrar="Cerrar productos"
      onCerrar={props.onCerrar}
    >
      {live.productos.length === 0 && <p>Todavía no cargó productos.</p>}
      <ul className={styles.lista}>
        {live.productos.map((item) => {
          const { tipo, reserva } = estadoItem(live, item, props);
          return (
            <li key={item.id}>
              {item.foto ? <img className={styles.thumb} src={item.foto} alt="" /> : <span className={styles.thumb} />}
              <div>
                <h3>{item.titulo}</h3>
                <p className={styles.precio}>{formatPrecio(item.precio, item.moneda)}</p>
                <p className={styles.estado}>
                  {[
                    item.id === live.productoMostradoId ? 'Mostrando ahora' : null,
                    tipo === 'no_disponible' ? 'No disponible' : ETIQUETAS[item.estado],
                    item.pujaMasAlta && item.estado !== 'vendido' && !subastaCerrada(item, props.ahora) ? `En subasta: ${formatPrecio(item.pujaMasAlta, item.moneda)}` : null,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <BotonCompra
                live={live} item={item} tipo={tipo} reserva={reserva} ahora={props.ahora} anonimo={!props.userId} secundario
                onComprar={() => props.onComprar(item)} onVerPago={props.onVerPago}
              />
            </li>
          );
        })}
      </ul>
    </Hoja>
  );
}
