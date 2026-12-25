import Link from 'next/link';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { formatoCuenta } from '@/lib/lives/feed/reloj';
import type { Live, ProductoLive, Reserva } from '@/lib/lives/feed/types';
import type { EstadoItem } from './estado-item';
import styles from './lives-feed.module.css';

type Props = {
  live: Live;
  item: ProductoLive;
  tipo: EstadoItem;
  reserva?: Reserva;
  ahora: number;
  anonimo: boolean;
  secundario?: boolean;
  ignorarToque?(): boolean;
  onComprar(abridor: HTMLButtonElement): void;
  onVerPago(reservaId: string): void;
};

export function BotonCompra({ live, item, tipo, reserva, ahora, anonimo, secundario, ignorarToque, onComprar, onVerPago }: Props) {
  const clase = `${styles.btn} ${secundario ? styles.sec : styles.pri}`;

  if (tipo === 'mio' && reserva) {
    const verbo = reserva.pagoReportadoEn ? 'Ver pago' : 'Pagar';
    const cuenta = formatoCuenta(Date.parse(reserva.venceEn) - ahora);
    return (
      <button type="button" className={clase} data-pago={reserva.id} aria-label={`${verbo} ${item.titulo} · ${cuenta}`} onClick={() => onVerPago(reserva.id)}>
        {verbo} {cuenta}
      </button>
    );
  }

  if (tipo === 'proximamente') return null;

  if (tipo === 'venta' && anonimo) {
    return (
      <Link
        className={clase} aria-label={`Comprar ${item.titulo}`} href={buildAuthPath('/auth', `/lives/${live.id}`)}
        onClick={(e) => { if (ignorarToque?.()) e.preventDefault(); }}
      >
        <span className={styles.recorte}>Comprar {item.titulo}</span>
      </Link>
    );
  }

  const textos: Record<Exclude<EstadoItem, 'proximamente'>, [string, string]> = {
    venta: [`Comprar ${item.titulo}`, `Comprar ${item.titulo}`],
    ocupado: ['Reservando…', `Reservando… ${item.titulo}`],
    otro: ['Reservado', `Reservado: ${item.titulo}`],
    vendido: ['Vendido', `Vendido: ${item.titulo}`],
    terminado: ['Terminado', `Terminado: ${item.titulo}`],
    no_disponible: ['No disponible', `No disponible: ${item.titulo}`],
    propio: ['Tu producto', `Tu producto: ${item.titulo}`],
    mio: ['Pagar', `Pagar ${item.titulo}`],
  };
  const [texto, etiqueta] = textos[tipo];
  return (
    <button
      type="button" className={clase} aria-label={etiqueta} disabled={tipo !== 'venta'}
      onClick={(e) => { if (!ignorarToque?.()) onComprar(e.currentTarget); }}
    >
      <span className={styles.recorte}>{texto}</span>
    </button>
  );
}
