import type { PuntoEntrega } from '@/lib/envios/config';
import type { ResultadoLive } from '@/lib/lives/buscar/types';
import type { Silencio } from '@/lib/moderacion/silencio';
import type { ProveedorPagos } from '@/lib/pagos/types';
import type { EstadoLive, EstadoLiveProducto, EstadoReservaLive } from '@/lib/supabase/types';

export type ProductoLive = {
  id: string;
  liveId: string;
  productoId: string;
  titulo: string;
  foto: string | null;
  detalle: string;
  descripcion: string;
  orden: number;
  salioEn: string | null;
  precio: number;
  moneda: string;
  estado: EstadoLiveProducto;
  venceEn: string | null;
  compradorNombre: string | null;
  pujaMasAlta: number | null;
  /** Puntos de entrega de quien vende; falta si no se pudieron leer. */
  entregas?: PuntoEntrega[];
  /** Disponible en el live, pero el producto ya no se puede reservar. */
  noDisponible?: boolean;
  /** Cierre de su subasta activa: desde ese momento tampoco se puede reservar. */
  subastaCierraEn?: string | null;
};

export type Live = {
  id: string;
  vendedorId: string;
  vendedorNombre: string;
  vendedorFoto?: string | null;
  vendedorVerificado?: boolean;
  zona: string | null;
  titulo: string;
  estado: EstadoLive;
  playbackUrl: string | null;
  poster: string | null;
  productoMostradoId: string | null;
  mensajesOcultos: string[];
  /** Falta si no se pudieron leer. */
  tags?: string[];
  /** Solo en datos de muestra: todavía no hay fuente real de espectadores. */
  espectadores?: number;
  productos: ProductoLive[];
};

export type Mensaje = {
  id: string;
  esVendedor: boolean;
  esModerador?: boolean;
  autorNombre: string;
  autorFoto?: string | null;
  texto: string;
  creadoEn: string;
};

export type Reserva = {
  id: string;
  liveId: string;
  liveProductoId: string;
  productoId: string;
  precio: number;
  moneda: string;
  estado: EstadoReservaLive;
  venceEn: string;
  pagoReportadoEn: string | null;
  /** La soltó o se le venció, pero le permitieron volver a comprar. */
  puedeVolver?: boolean;
  titulo: string;
  foto: string | null;
  vendedorNombre: string;
};

/** La sesión se cerró, venció, se revocó o ahora es de otra persona. */
export class SesionPerdida extends Error {}

/** `hasta` y `motivo` llegan con SILENCIADO. */
export type Fallo = { ok: false; codigo: string | null; error: string; precio?: number; hasta?: string | null; motivo?: string };
export type Respuesta = { ok: true; reservaId?: string; venceEn?: string; mensajeId?: string } | Fallo;

export type CambioLive = Pick<Live, 'estado' | 'productoMostradoId' | 'mensajesOcultos' | 'playbackUrl'>;
export type CambioProducto = Pick<ProductoLive, 'id' | 'precio' | 'estado' | 'venceEn' | 'compradorNombre' | 'orden' | 'salioEn'>;

export type EventosLive = {
  onLive(cambio: CambioLive): void;
  onProducto(cambio: CambioProducto): void;
  onMensaje(mensaje: Mensaje): void;
  /** Cada vez que el canal queda conectado, también después de una caída. */
  onSincronizar(): void;
  /** Falso mientras no lleguen avisos: hay que volver a consultar cada tanto. */
  onConexion?(conectado: boolean): void;
};

export interface FuenteLives {
  /** Ausente sin sesión o sin pago con QR. */
  readonly pagos?: ProveedorPagos;
  /** Lives al aire; `primeroId` va primero aunque ya haya terminado. */
  listar(primeroId?: string): Promise<Live[]>;
  /** Solo los ids de los que están al aire: consulta liviana para saber si empezó otro. */
  alAire(): Promise<string[]>;
  /** Lives al aire que coinciden, ya ordenados. */
  buscar(texto: string): Promise<ResultadoLive[]>;
  /** Avisa cuando puede haber empezado un live. */
  suscribirAlAire(alCambiar: () => void): () => void;
  obtener(liveId: string): Promise<Live | null>;
  mensajes(liveId: string): Promise<Mensaje[]>;
  /** false si la cuenta está restringida: no ve lives ni puede comprar. */
  habilitada(): Promise<boolean>;
  /** Reservas propias recientes, en cualquier estado. */
  reservas(): Promise<Reserva[]>;
  suscribirLive(liveId: string, eventos: EventosLive): () => void;
  suscribirReservas(alCambiar: () => void): () => void;
  reservar(liveProductoId: string, precioVisto: number): Promise<Respuesta>;
  reportarPago(reservaId: string): Promise<Respuesta>;
  liberar(reservaId: string): Promise<Respuesta>;
  vencer(): Promise<void>;
  enviarMensaje(liveId: string, texto: string): Promise<Respuesta>;
  /** null: puede escribir. Lanza si no se pudo saber. */
  miSilencio(liveId: string): Promise<Silencio | null>;
}
