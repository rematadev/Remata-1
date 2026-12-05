import type { DeliveryProvider, ResultadoConsultaEnvio, ResultadoEnvio } from './types';

export type YangoConfig = { apiUrl?: string; apiKey?: string };

const ERROR_NO_CONFIGURADO = 'Yango no está configurado.';
const ERROR_NO_DISPONIBLE = 'La integración con Yango todavía no está disponible.';

/**
 * Stub de Yango: nunca hace llamadas de red.
 * TODO(#002, BACKLOG.md): confirmar si Yango Bolivia ofrece una API empresarial
 * e implementar solicitarEnvio/consultarEnvio contra ella. Si no existe, se
 * reemplaza por otro courier implementando DeliveryProvider.
 */
export class YangoDeliveryProvider implements DeliveryProvider {
  readonly nombre = 'yango' as const;
  private readonly configurado: boolean;

  constructor(config: YangoConfig) {
    this.configurado = Boolean(config.apiUrl) && Boolean(config.apiKey);
  }

  // Typed via the interface so callers keep the parameter; the stub ignores it.
  readonly solicitarEnvio: DeliveryProvider['solicitarEnvio'] = async (): Promise<ResultadoEnvio> =>
    this.noDisponible();

  readonly consultarEnvio: DeliveryProvider['consultarEnvio'] = async (): Promise<ResultadoConsultaEnvio> =>
    this.noDisponible();

  private noDisponible(): { ok: false; error: string } {
    return { ok: false, error: this.configurado ? ERROR_NO_DISPONIBLE : ERROR_NO_CONFIGURADO };
  }
}
