import { conLimite } from '@/lib/lives/feed/con-limite';
import { encuadrar } from './encuadre';

export type Credenciales = { ingestEndpoint: string; streamKey: string };
/** null: se perdió esa fuente y se sigue con la otra. */
export type Medios = { video: MediaStream | null; audio: MediaStream | null; ancho: number; alto: number };

export type Emisor = {
  /** Resuelve recién cuando el video está conectado. */
  iniciar(credenciales: Credenciales, medios: Medios): Promise<void>;
  cambiarMedios(medios: Medios): Promise<void>;
  encuadrar(ancho: number, alto: number): void;
  destruir(): void;
};
export type CrearEmisor = (alCaer: () => void) => Emisor;

export type SdkEmision = {
  isSupported(): boolean;
  create(config: { streamConfig: StreamConfig; ingestEndpoint: string }): ClienteEmision;
  BASIC_PORTRAIT: StreamConfig;
  BroadcastClientEvents: { CONNECTION_STATE_CHANGE: string };
};
type StreamConfig = { maxResolution: { width: number; height: number }; maxFramerate: number; maxBitrate: number };
type Posicion = { index: number; x?: number; y?: number; width?: number; height?: number };
type ClienteEmision = {
  addVideoInputDevice(stream: MediaStream, nombre: string, posicion: Posicion): Promise<void>;
  addAudioInputDevice(stream: MediaStream, nombre: string): Promise<void>;
  removeVideoInputDevice(nombre: string): void;
  removeAudioInputDevice(nombre: string): void;
  updateVideoDeviceComposition(nombre: string, posicion: Posicion): void;
  on(evento: string, fn: (estado: string) => void): void;
  getConnectionState(): string;
  startBroadcast(streamKey: string): Promise<unknown>;
  stopBroadcast(): void;
  delete(): void;
};

export class NavegadorNoSoportado extends Error {
  override readonly name = 'NavegadorNoSoportado';
  override readonly message = 'Este navegador no permite transmitir. Abrí Remata en Chrome o Safari.';
}

const CAMARA = 'camara';
const MICROFONO = 'microfono';
const CONECTADO = ['connected', 'completed'];
const CAIDO = ['disconnected', 'failed', 'closed'];

// Import dinámico: el SDK solo se descarga al transmitir en un canal real.
const cargarSdk = async (): Promise<SdkEmision> => {
  const modulo = await import('amazon-ivs-web-broadcast');
  return ('default' in modulo ? modulo.default : modulo) as unknown as SdkEmision;
};

export function crearEmisorIvs(cargar: () => Promise<SdkEmision> = cargarSdk, limiteMs = 15_000): CrearEmisor {
  return (alCaer) => {
    let cliente: ClienteEmision | null = null;
    let lienzo = { width: 480, height: 852 };
    let destruido = false;
    let conectado = false;
    let conVideo = false;
    let conAudio = false;

    async function poner(medios: Medios) {
      if (medios.video) {
        await cliente?.addVideoInputDevice(medios.video, CAMARA, encuadrar(medios.ancho, medios.alto, lienzo));
        conVideo = true;
      }
      if (medios.audio) {
        await cliente?.addAudioInputDevice(medios.audio, MICROFONO);
        conAudio = true;
      }
    }

    function destruir() {
      destruido = true;
      const actual = cliente;
      cliente = null;
      if (!actual) return;
      try {
        actual.stopBroadcast();
        actual.delete();
      } catch (error) {
        console.error('emisor IVS: no se pudo cerrar', error instanceof Error ? error.name : 'desconocido');
      }
    }

    return {
      async iniciar({ ingestEndpoint, streamKey }, medios) {
        const sdk = await cargar();
        if (destruido) throw new Error('Emisión cancelada.');
        if (!sdk.isSupported()) throw new NavegadorNoSoportado();
        lienzo = sdk.BASIC_PORTRAIT.maxResolution;
        const nuevo = sdk.create({ streamConfig: sdk.BASIC_PORTRAIT, ingestEndpoint });
        cliente = nuevo;
        let listo = () => {};
        let fallar = () => {};
        const conexion = new Promise<void>((resolve, reject) => {
          listo = resolve;
          fallar = () => reject(new Error('Conexión rechazada.'));
        });
        conexion.catch(() => {});
        nuevo.on(sdk.BroadcastClientEvents.CONNECTION_STATE_CHANGE, (estado) => {
          if (destruido) return;
          if (CONECTADO.includes(estado)) return listo();
          if (!CAIDO.includes(estado)) return;
          fallar();
          if (conectado) {
            conectado = false;
            alCaer();
          }
        });
        try {
          await poner(medios);
          if (destruido) throw new Error('Emisión cancelada.');
          const fallo = await nuevo.startBroadcast(streamKey);
          // El error del SDK puede citar la clave: no se propaga ni se registra.
          if (fallo) throw new Error('IVS rechazó la emisión.');
          if (!CONECTADO.includes(nuevo.getConnectionState())) await conLimite(conexion, limiteMs);
          if (CAIDO.includes(nuevo.getConnectionState())) throw new Error('Conexión perdida.');
          conectado = true;
        } catch {
          destruir();
          throw new Error('No se pudo conectar la emisión.');
        }
      },
      async cambiarMedios(medios) {
        if (conVideo) cliente?.removeVideoInputDevice(CAMARA);
        if (conAudio) cliente?.removeAudioInputDevice(MICROFONO);
        conVideo = conAudio = false;
        await poner(medios);
      },
      encuadrar(ancho, alto) {
        if (conVideo) cliente?.updateVideoDeviceComposition(CAMARA, encuadrar(ancho, alto, lienzo));
      },
      destruir,
    };
  };
}

/** Desarrollo sin AWS: conecta enseguida y se cae si el navegador queda sin conexión. */
export const crearEmisorSimulado: CrearEmisor = (alCaer) => {
  let escucha: (() => void) | null = null;
  const soltar = () => {
    if (escucha) window.removeEventListener('offline', escucha);
    escucha = null;
  };
  return {
    async iniciar() {
      if (!navigator.onLine) throw new Error('Sin conexión.');
      soltar();
      escucha = () => {
        soltar();
        alCaer();
      };
      window.addEventListener('offline', escucha);
    },
    async cambiarMedios() {},
    encuadrar() {},
    destruir: soltar,
  };
};

export const crearEmisor: CrearEmisor = (alCaer) => {
  let real: Emisor | null = null;
  return {
    iniciar(credenciales, medios) {
      const crear = credenciales.ingestEndpoint.endsWith('.invalid') ? crearEmisorSimulado : crearEmisorIvs();
      real = crear(alCaer);
      return real.iniciar(credenciales, medios);
    },
    cambiarMedios: async (medios) => real?.cambiarMedios(medios),
    encuadrar: (ancho, alto) => real?.encuadrar(ancho, alto),
    destruir: () => real?.destruir(),
  };
};
