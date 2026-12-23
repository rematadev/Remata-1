import { LiveVideoError, type CanalCreado, type LiveVideoProvider } from './types';

const playback = (channelArn: string) => `https://mock.playback.invalid/${channelArn}.m3u8`;

/** Proveedor sin cuenta de AWS y determinista; no transmite video. */
export class MockLiveVideoProvider implements LiveVideoProvider {
  readonly nombre = 'mock' as const;
  private creados = 0;

  async crearCanal(liveId: string): Promise<CanalCreado> {
    this.creados += 1;
    const sufijo = `${liveId}-${this.creados}`;
    const channelArn = `mock-canal-${sufijo}`;
    return {
      channelArn,
      ingestEndpoint: 'mock.ingest.invalid',
      streamKey: `mock-stream-key-${sufijo}`,
      playbackUrl: playback(channelArn),
    };
  }

  async obtenerPlaybackUrl(channelArn: string): Promise<string> {
    return playback(channelArn);
  }

  readonly detenerStream: LiveVideoProvider['detenerStream'] = async () => {};

  readonly eliminarCanal: LiveVideoProvider['eliminarCanal'] = async (channelArn) => {
    // En desarrollo contra una base real, darlo por borrado dejaría el canal emitiendo en AWS.
    if (channelArn.startsWith('arn:')) throw new LiveVideoError('El proveedor simulado no puede borrar un canal de IVS.');
  };
}
