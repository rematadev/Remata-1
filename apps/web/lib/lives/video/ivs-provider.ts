import {
  CreateChannelCommand,
  DeleteChannelCommand,
  GetChannelCommand,
  StopStreamCommand,
  type IvsClient,
} from '@aws-sdk/client-ivs';
import { LiveVideoError, type CanalCreado, type LiveVideoProvider } from './types';

export type IvsSender = Pick<IvsClient, 'send'>;

const INTENTOS_ELIMINAR = 3;

const nombreDe = (error: unknown) => (error instanceof Error ? error.name : 'Error');

// El error original puede traer ARNs: solo se conserva su nombre.
const fallo = (operacion: string, error: unknown) =>
  new LiveVideoError(`IVS: ${operacion} falló (${nombreDe(error)}).`);

export class IvsLiveVideoProvider implements LiveVideoProvider {
  readonly nombre = 'ivs' as const;

  constructor(
    private readonly client: IvsSender,
    private readonly esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async crearCanal(liveId: string): Promise<CanalCreado> {
    // BASIC no transcodifica: el navegador emite el 9:16 que ven los espectadores.
    const salida = await this.client
      .send(new CreateChannelCommand({
        name: `remata-live-${liveId}`,
        type: 'BASIC',
        latencyMode: 'LOW',
      }))
      // Sin respuesta, el canal pudo crearse igual.
      .catch((error: unknown) => {
        throw new LiveVideoError(`${fallo('CreateChannel', error).message} Revisar remata-live-${liveId}.`);
      });

    const { arn, ingestEndpoint, playbackUrl } = salida.channel ?? {};
    const streamKey = salida.streamKey?.value;

    if (!arn || !ingestEndpoint || !playbackUrl || !streamKey) {
      const borrado = !arn || (await this.eliminarCanal(arn).then(() => true, () => false));
      throw new LiveVideoError(
        `IVS: CreateChannel devolvió una respuesta incompleta.${borrado ? '' : ` Borrar a mano remata-live-${liveId}.`}`,
      );
    }

    return { channelArn: arn, ingestEndpoint, streamKey, playbackUrl };
  }

  async obtenerPlaybackUrl(channelArn: string): Promise<string> {
    const salida = await this.client
      .send(new GetChannelCommand({ arn: channelArn }))
      .catch((error: unknown) => { throw fallo('GetChannel', error); });
    const url = salida.channel?.playbackUrl;
    if (!url) throw new LiveVideoError('IVS: GetChannel devolvió una respuesta incompleta.');
    return url;
  }

  async detenerStream(channelArn: string): Promise<void> {
    try {
      await this.client.send(new StopStreamCommand({ channelArn }));
    } catch (error) {
      if (['ChannelNotBroadcasting', 'ResourceNotFoundException'].includes(nombreDe(error))) return;
      throw fallo('StopStream', error);
    }
  }

  async eliminarCanal(channelArn: string): Promise<void> {
    for (let intento = 1; ; intento += 1) {
      try {
        await this.client.send(new DeleteChannelCommand({ arn: channelArn }));
        return;
      } catch (error) {
        if (nombreDe(error) === 'ResourceNotFoundException') return;
        // Tras StopStream el canal puede seguir "en vivo" un instante.
        if (nombreDe(error) !== 'ConflictException' || intento === INTENTOS_ELIMINAR) {
          throw fallo('DeleteChannel', error);
        }
        await this.esperar(1000);
      }
    }
  }
}
