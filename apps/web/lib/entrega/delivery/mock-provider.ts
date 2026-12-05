import type {
  DeliveryProvider,
  EstadoEnvio,
  ResultadoConsultaEnvio,
  ResultadoEnvio,
  SolicitudEnvio,
} from './types';

/** Proveedor en memoria y determinista para desarrollo y tests. */
export class MockDeliveryProvider implements DeliveryProvider {
  readonly nombre = 'mock' as const;
  private readonly envios = new Map<string, EstadoEnvio>();

  async solicitarEnvio(solicitud: SolicitudEnvio): Promise<ResultadoEnvio> {
    const envioId = `mock-${solicitud.ordenId}`;
    this.envios.set(envioId, 'solicitado');
    return { ok: true, envioId, estado: 'solicitado' };
  }

  async consultarEnvio(envioId: string): Promise<ResultadoConsultaEnvio> {
    const estado = this.envios.get(envioId);
    if (!estado) return { ok: false, error: 'No se encontró el envío.' };
    return { ok: true, envioId, estado };
  }
}
