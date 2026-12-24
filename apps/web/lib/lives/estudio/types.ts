import type { ServiciosCarga } from '@/lib/lives/carga-rapida/servicios';
import type { CambioLive, EventosLive, Live, Mensaje } from '@/lib/lives/feed/types';
import type { PrepararCanalResult } from '@/lib/lives/action-state';

export type { CambioLive, EventosLive, Live, Mensaje };

export type ProductoCatalogo = {
  id: string;
  titulo: string;
  foto: string | null;
  detalle: string;
  precioBase: number;
  moneda: string;
  enSubasta: boolean;
  pujaMasAlta: number | null;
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

/** Una reserva propia que venció sin que se confirmara el pago. */
export type ReservaVencida = {
  id: string;
  titulo: string;
  precio: number;
  moneda: string;
  pagoReportado: boolean;
  compradorNombre: string | null;
};

export type Resultado = { ok: true; id?: string } | { ok: false; codigo: string | null; error: string };

export interface FuenteEstudio {
  /** false si la cuenta está restringida. */
  habilitada(): Promise<boolean>;
  liveAbierto(): Promise<Live | null>;
  obtener(liveId: string): Promise<Live | null>;
  mensajes(liveId: string): Promise<Mensaje[]>;
  suscribirLive(liveId: string, eventos: EventosLive): () => void;
  catalogo(): Promise<ProductoCatalogo[]>;
  reservas(): Promise<ReservaVendedor[]>;
  vencidas(): Promise<ReservaVencida[]>;
  suscribirReservas(alCambiar: () => void): () => void;
  crearLive(titulo: string): Promise<Resultado>;
  agregarProducto(liveId: string, productoId: string, precio: number): Promise<Resultado>;
  actualizarPrecio(liveProductoId: string, precio: number): Promise<Resultado>;
  mostrar(liveId: string, liveProductoId: string | null): Promise<Resultado>;
  prepararCanal(liveId: string): Promise<PrepararCanalResult>;
  iniciar(liveId: string): Promise<Resultado>;
  finalizar(liveId: string): Promise<Resultado>;
  confirmarPago(reservaId: string): Promise<Resultado>;
  enviarMensaje(liveId: string, texto: string): Promise<Resultado>;
  ocultarMensaje(mensajeId: string): Promise<Resultado>;
  vencer(): Promise<void>;
  /** Solo la fuente de muestra: la carga rápida guarda en ella y no en Supabase. */
  serviciosCarga?: ServiciosCarga;
}
