import type { AvisoRemata } from '@/lib/avisos-remata/leer';
import type { ServiciosCarga } from '@/lib/lives/carga-rapida/servicios';
import type { CambioLive, EventosLive, Live, Mensaje } from '@/lib/lives/feed/types';
import type { PrepararCanalResult } from '@/lib/lives/action-state';

export type { CambioLive, EventosLive, Live, Mensaje };

export type ProductoCatalogo = {
  id: string;
  titulo: string;
  foto: string | null;
  detalle: string;
  descripcion?: string;
  precioBase: number;
  moneda: string;
  enSubasta: boolean;
  pujaMasAlta: number | null;
  /** Nombre de la subcategoría: de ahí salen los tags sugeridos. */
  subcategoria?: string;
};

/** Una reserva abierta de un live propio. */
export type ReservaVendedor = {
  id: string;
  liveId: string;
  liveProductoId: string;
  precio: number;
  moneda: string;
  venceEn: string;
  pagoReportadoEn: string | null;
  enSubasta: boolean;
  titulo: string;
  foto: string | null;
  compradorNombre: string;
};

/** Una reserva propia que venció o se liberó sin que se confirmara el pago. */
export type ReservaVencida = {
  id: string;
  titulo: string;
  precio: number;
  moneda: string;
  pagoReportado: boolean;
  compradorNombre: string | null;
  liveId?: string;
  liveProductoId?: string;
  estado?: 'vencida' | 'liberada';
  puedeVolver?: boolean;
  resueltaEn?: string;
};

/** Alguien que soltó un producto o dejó vencer el pago y ya no puede comprarlo en este live. */
export type SinRecompra = { id: string; titulo: string; compradorNombre: string; estado: 'vencida' | 'liberada' };

type Fallo = { ok: false; codigo: string | null; error: string };
export type Resultado = { ok: true; id?: string } | Fallo;
export type ResultadoTags = { ok: true; tags: string[]; version: number } | (Fallo & { version?: number });
export type ResultadoPase = { ok: true; id: string | null } | Fallo;

export interface FuenteEstudio {
  /** false si la cuenta está restringida. */
  habilitada(): Promise<boolean>;
  /** El cobro con QR marca las ventas solo. null: no se pudo saber. */
  pagosActivos(): Promise<boolean | null>;
  liveAbierto(): Promise<Live | null>;
  obtener(liveId: string): Promise<Live | null>;
  mensajes(liveId: string): Promise<Mensaje[]>;
  suscribirLive(liveId: string, eventos: EventosLive): () => void;
  catalogo(): Promise<ProductoCatalogo[]>;
  reservas(): Promise<ReservaVendedor[]>;
  vencidas(): Promise<ReservaVencida[]>;
  sinRecompra(liveId: string): Promise<SinRecompra[]>;
  permitirRecompra(reservaId: string): Promise<Resultado>;
  suscribirReservas(alCambiar: () => void): () => void;
  crearLive(titulo: string): Promise<Resultado>;
  tags(liveId: string): Promise<string[]>;
  /** Reemplaza la lista completa. Con una versión atrasada la rechaza y devuelve la actual. */
  guardarTags(liveId: string, tags: string[], version?: number): Promise<ResultadoTags>;
  agregarProducto(liveId: string, productoId: string, precio: number): Promise<Resultado>;
  actualizarPrecio(liveProductoId: string, precio: number): Promise<Resultado>;
  pasarSiguiente(liveId: string, desde: string | null): Promise<ResultadoPase>;
  reordenar(liveId: string, ids: string[]): Promise<Resultado>;
  editar(liveProductoId: string, precio: number, descripcion: string): Promise<Resultado>;
  quitar(liveProductoId: string): Promise<Resultado>;
  mostrar(liveId: string, liveProductoId: string | null): Promise<Resultado>;
  prepararCanal(liveId: string): Promise<PrepararCanalResult>;
  iniciar(liveId: string): Promise<Resultado>;
  finalizar(liveId: string): Promise<Resultado>;
  confirmarPago(reservaId: string): Promise<Resultado>;
  enviarMensaje(liveId: string, texto: string): Promise<Resultado>;
  ocultarMensaje(mensajeId: string): Promise<Resultado>;
  vencer(): Promise<void>;
  /** Lo que Remata hizo sobre lo propio. null: no se pudo leer. La muestra no lo tiene. */
  avisosRemata?(): Promise<AvisoRemata[] | null>;
  /** Solo la fuente de muestra: la carga rápida guarda en ella y no en Supabase. */
  serviciosCarga?: ServiciosCarga;
}
