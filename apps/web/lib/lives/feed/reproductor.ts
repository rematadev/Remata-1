export type EstadoVideo = 'cargando' | 'reproduciendo' | 'terminado' | 'error';

export type OpcionesReproductor = {
  url: string;
  video: HTMLVideoElement;
  silenciado: boolean;
  alCambiar(estado: EstadoVideo): void;
  /** El navegador no dejó reproducir con sonido. */
  alBloquearSonido(): void;
};

export type Reproductor = {
  silenciar(silenciado: boolean): void;
  destruir(): void;
};

export type CrearReproductor = (opciones: OpcionesReproductor) => Reproductor;

export function esUrlSimulada(url: string) {
  try {
    return new URL(url).hostname.endsWith('.invalid');
  } catch {
    return false;
  }
}

export const crearReproductorSimulado: CrearReproductor = ({ url, alCambiar }) => {
  alCambiar('cargando');
  const espera = setTimeout(() => alCambiar(url.includes('/error') ? 'error' : 'reproduciendo'), 0);
  return {
    silenciar() {},
    destruir: () => clearTimeout(espera),
  };
};

type JugadorIvs = {
  attachHTMLVideoElement(video: HTMLVideoElement): void;
  addEventListener(evento: string, fn: () => void): void;
  setMuted(silenciado: boolean): void;
  load(url: string): void;
  play(): void;
  delete(): void;
};

export type SdkIvs = {
  isPlayerSupported: boolean;
  create(config: { wasmWorker: string; wasmBinary: string }): JugadorIvs;
  PlayerState: { PLAYING: string; ENDED: string; BUFFERING: string };
  PlayerEventType: { ERROR: string; AUDIO_BLOCKED: string; PLAYBACK_BLOCKED: string };
};

// Import dinámico: el SDK solo se descarga al reproducir un canal real.
const cargarSdk = async () => (await import('amazon-ivs-player')) as SdkIvs;

export function crearReproductorIvs(cargar: () => Promise<SdkIvs> = cargarSdk): CrearReproductor {
  return ({ url, video, silenciado, alCambiar, alBloquearSonido }) => {
    let jugador: JugadorIvs | null = null;
    let destruido = false;
    let mudo = silenciado;
    alCambiar('cargando');

    cargar()
      .then((sdk) => {
        if (destruido) return;
        if (!sdk.isPlayerSupported) return alCambiar('error');
        const base = `${window.location.origin}/ivs/amazon-ivs-wasmworker.min`;
        const nuevo = sdk.create({ wasmWorker: `${base}.js`, wasmBinary: `${base}.wasm` });
        jugador = nuevo;
        nuevo.attachHTMLVideoElement(video);
        nuevo.addEventListener(sdk.PlayerState.PLAYING, () => alCambiar('reproduciendo'));
        nuevo.addEventListener(sdk.PlayerState.BUFFERING, () => alCambiar('cargando'));
        nuevo.addEventListener(sdk.PlayerState.ENDED, () => alCambiar('terminado'));
        nuevo.addEventListener(sdk.PlayerEventType.ERROR, () => alCambiar('error'));
        nuevo.addEventListener(sdk.PlayerEventType.AUDIO_BLOCKED, () => {
          nuevo.setMuted(true);
          alBloquearSonido();
        });
        nuevo.addEventListener(sdk.PlayerEventType.PLAYBACK_BLOCKED, () => {
          nuevo.setMuted(true);
          nuevo.play();
          alBloquearSonido();
        });
        nuevo.setMuted(mudo);
        nuevo.load(url);
        nuevo.play();
      })
      .catch((error: unknown) => {
        console.error('reproductor IVS: no se pudo iniciar', error);
        if (!destruido) alCambiar('error');
      });

    return {
      silenciar(valor) {
        mudo = valor;
        jugador?.setMuted(valor);
      },
      destruir() {
        destruido = true;
        jugador?.delete();
        jugador = null;
      },
    };
  };
}

export const crearReproductor: CrearReproductor = (opciones) =>
  (esUrlSimulada(opciones.url) ? crearReproductorSimulado : crearReproductorIvs())(opciones);
