/** Estados de un envío según el proveedor de delivery. */
export type EstadoEnvio = 'solicitado' | 'asignado' | 'en_camino' | 'entregado' | 'cancelado';

export type NombreDeliveryProvider = 'mock' | 'yango';

/** Datos para pedir un envío de una orden ya coordinada y pagada. */
export type SolicitudEnvio = {
  ordenId: string;
  /** Retiro donde el vendedor. */
  origen: { vendedorId: string; direccion?: string };
  destino: { direccion: string };
  /** ISO 8601, horario confirmado por ambas partes. */
  horario: string;
  telefonoComprador?: string;
  telefonoVendedor?: string;
};

/** `error` es un mensaje en español apto para mostrar al usuario. */
export type ResultadoEnvio =
  | { ok: true; envioId: string; estado: EstadoEnvio }
  | { ok: false; error: string };

export type ResultadoConsultaEnvio =
  | { ok: true; envioId: string; estado: EstadoEnvio }
  | { ok: false; error: string };

/** Adaptador de courier: cambiar de proveedor no cambia el flujo de la orden. */
export interface DeliveryProvider {
  readonly nombre: NombreDeliveryProvider;
  solicitarEnvio(solicitud: SolicitudEnvio): Promise<ResultadoEnvio>;
  consultarEnvio(envioId: string): Promise<ResultadoConsultaEnvio>;
}
