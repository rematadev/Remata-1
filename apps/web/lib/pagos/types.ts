export type EstadoPago = 'pendiente' | 'pagado' | 'vencido' | 'anulado' | 'a_devolver' | 'devuelto';

export type Pago = {
  id: string;
  reservaId: string | null;
  ordenId: string | null;
  productoId: string;
  monto: number;
  moneda: string;
  proveedor: string;
  estado: EstadoPago;
  venceEn: string;
  pagadoEn: string | null;
  /** La compra se había concretado y Remata decidió devolverla: no es un pago tardío. */
  compraDevuelta?: boolean;
};

export type Origen = { reservaId: string } | { ordenId: string };

/** Lo que hace falta para pagar: solo lo recibe quien compra. */
export type Cobro = { pagoId: string; monto: number; moneda: string; contenidoQr: string; venceEn: string };

export type RespuestaCobro = { ok: true; cobro: Cobro } | { ok: false; codigo: string | null; error: string };

export type Simulador = (pagoId: string) => Promise<{ ok: true } | { ok: false; error: string }>;

export interface ProveedorPagos {
  activos(): Promise<boolean>;
  /** Idempotente mientras el QR siga vigente. */
  crear(origen: Origen): Promise<RespuestaCobro>;
  /** Pagos propios como comprador, el más nuevo primero. */
  listar(origen?: Origen): Promise<Pago[]>;
  /** La orden que dejó una reserva pagada, para coordinar la entrega. */
  ordenDeReserva(reservaId: string): Promise<string | null>;
  suscribir(alCambiar: () => void): () => void;
  /** null salvo con el proveedor de prueba. */
  simulador(proveedor: string): Simulador | null;
}

export type Devolucion = { pagoId: string; titulo: string; monto: number; moneda: string; estado: 'a_devolver' | 'devuelto'; compraDevuelta?: boolean };
