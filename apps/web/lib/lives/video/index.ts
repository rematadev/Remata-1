// Server-only: reads AWS credentials from the environment.
import 'server-only';
import { IvsClient } from '@aws-sdk/client-ivs';
import { IvsLiveVideoProvider } from './ivs-provider';
import { MockLiveVideoProvider } from './mock-provider';
import { LiveVideoError, type LiveVideoProvider } from './types';

export type LiveVideoEnv = Partial<Record<string, string | undefined>>;

/** Sin estos límites una llamada colgada a IVS frena la acción o la limpieza. */
export const LIMITES_IVS = { connectionTimeout: 3000, requestTimeout: 8000, socketTimeout: 8000 };

export function getLiveVideoProvider(env: LiveVideoEnv = process.env, limites = LIMITES_IVS): LiveVideoProvider {
  const produccion = env.NODE_ENV === 'production';
  const nombre = env.LIVE_VIDEO_PROVIDER || (produccion ? 'ivs' : 'mock');

  if (nombre === 'mock') {
    if (produccion) throw new LiveVideoError('LIVE_VIDEO_PROVIDER=mock no está permitido en producción.');
    return new MockLiveVideoProvider();
  }
  if (nombre !== 'ivs') {
    throw new LiveVideoError('LIVE_VIDEO_PROVIDER desconocido. Se esperaba "mock" o "ivs".');
  }

  // Nombres propios: el hosting define AWS_REGION con una región que puede no tener IVS.
  const { IVS_ACCESS_KEY_ID: accessKeyId, IVS_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (!accessKeyId || !secretAccessKey) {
    const faltan = ['IVS_ACCESS_KEY_ID', 'IVS_SECRET_ACCESS_KEY'].filter((v) => !env[v]).join(', ');
    throw new LiveVideoError(`Configuración de IVS incompleta: falta ${faltan}.`);
  }

  return new IvsLiveVideoProvider(
    new IvsClient({
      region: env.IVS_REGION || 'us-east-1',
      credentials: { accessKeyId, secretAccessKey },
      // Un CreateChannel reintentado crea un segundo canal que nadie registra; el resto lo reintenta la limpieza.
      maxAttempts: 1,
      // Sin throwOnRequestTimeout el SDK solo avisa y sigue esperando.
      requestHandler: { ...limites, throwOnRequestTimeout: true },
    }),
  );
}

export * from './types';
