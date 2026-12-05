// Server-only: reads secrets from the environment. Do not import from client components.
import { MockDeliveryProvider } from './mock-provider';
import type { DeliveryProvider } from './types';
import { YangoDeliveryProvider } from './yango-provider';

export type DeliveryEnv = Partial<Record<string, string | undefined>>;

export function getDeliveryProvider(env: DeliveryEnv = process.env): DeliveryProvider {
  const nombre = env.DELIVERY_PROVIDER || 'mock';
  switch (nombre) {
    case 'mock':
      return new MockDeliveryProvider();
    case 'yango':
      return new YangoDeliveryProvider({ apiUrl: env.YANGO_API_URL, apiKey: env.YANGO_API_KEY });
    default:
      throw new Error(`Unknown DELIVERY_PROVIDER "${nombre}". Expected "mock" or "yango".`);
  }
}

export type * from './types';
export { MockDeliveryProvider } from './mock-provider';
export { YangoDeliveryProvider } from './yango-provider';
export { despacharEnvio, puedeDespachar } from './despachar';
