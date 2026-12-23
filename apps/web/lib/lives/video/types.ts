export type NombreLiveVideoProvider = 'mock' | 'ivs';

export type CanalCreado = {
  channelArn: string;
  /** Host de ingesta RTMPS / Web Broadcast, sin esquema. */
  ingestEndpoint: string;
  /** Secreto: solo para el vendedor dueño del live. */
  streamKey: string;
  playbackUrl: string;
};

/**
 * Adaptador de video en vivo. Los métodos lanzan LiveVideoError si fallan;
 * detener o eliminar algo que ya no existe no es un fallo.
 */
export interface LiveVideoProvider {
  readonly nombre: NombreLiveVideoProvider;
  crearCanal(liveId: string): Promise<CanalCreado>;
  obtenerPlaybackUrl(channelArn: string): Promise<string>;
  detenerStream(channelArn: string): Promise<void>;
  eliminarCanal(channelArn: string): Promise<void>;
}

/** El mensaje nunca incluye valores de AWS: se puede registrar en logs. */
export class LiveVideoError extends Error {
  override readonly name = 'LiveVideoError';
}
