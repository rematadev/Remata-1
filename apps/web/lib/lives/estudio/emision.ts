import type { CrearEmisor, Emisor, Medios } from './emisor';
import { NavegadorNoSoportado } from './emisor';
import type { FuenteEstudio } from './types';

export type EstadoEmision =
  | { fase: 'inactiva' }
  | { fase: 'conectando' }
  | { fase: 'al_aire' }
  | { fase: 'reconectando' }
  | { fase: 'fallo'; error: string }
  | { fase: 'terminada' };

export type Emision = {
  comenzar(): Promise<boolean>;
  cambiarMedios(): Promise<void>;
  encuadrar(ancho: number, alto: number): void;
  detener(): void;
};

export type OpcionesEmision = {
  liveId: string;
  fuente: Pick<FuenteEstudio, 'prepararCanal' | 'iniciar' | 'obtener'>;
  crearEmisor: CrearEmisor;
  medios(): Medios | null;
  alCambiar(estado: EstadoEmision): void;
  esperas?: number[];
};

const SIN_CONEXION = 'No pudimos conectar el video. Revisá tu internet y reintentá.';
type Intento = 'ok' | 'cancelado' | 'terminado' | { error: string };

export function crearEmision({ liveId, fuente, crearEmisor, medios, alCambiar, esperas = [1000, 2000, 4000, 8000, 15000] }: OpcionesEmision): Emision {
  let emisor: Emisor | null = null;
  // Cambia con cada arranque o corte: lo que venga de una vuelta anterior se descarta.
  let vuelta = 0;
  let espera: ReturnType<typeof setTimeout> | undefined;
  let alAire = false;
  let ocupada = false;
  // El emisor avisa una sola vez: una caída antes de estar al aire se recuerda acá.
  let caido = false;

  function soltar() {
    emisor?.destruir();
    emisor = null;
  }

  async function intentar(mia: number): Promise<Intento> {
    try {
      const live = await fuente.obtener(liveId);
      if (mia !== vuelta) return 'cancelado';
      if (!live || live.estado === 'finalizado') return 'terminado';
      // La clave de transmisión vive solo en esta variable: no se guarda ni se registra.
      const canal = await fuente.prepararCanal(liveId);
      if (mia !== vuelta) return 'cancelado';
      if (!canal.ok) return { error: canal.error };
      const entrada = medios();
      if (!entrada) return { error: 'Activá la cámara y el micrófono para transmitir.' };

      soltar();
      caido = false;
      const nuevo = crearEmisor(() => {
        if (emisor !== nuevo) return;
        if (alAire) void reconectar();
        else caido = true;
      });
      emisor = nuevo;
      await nuevo.iniciar({ ingestEndpoint: canal.ingestEndpoint, streamKey: canal.streamKey }, entrada);
      if (mia !== vuelta) {
        nuevo.destruir();
        return 'cancelado';
      }
      if (live.estado === 'preparando') {
        const salida = await fuente.iniciar(liveId);
        if (mia !== vuelta) return 'cancelado';
        if (!salida.ok) return { error: salida.error };
      }
      return 'ok';
    } catch (error) {
      if (mia !== vuelta) return 'cancelado';
      if (error instanceof NavegadorNoSoportado) return { error: error.message };
      console.error('estudio: no se pudo conectar la emisión', error instanceof Error ? error.name : 'desconocido');
      return { error: SIN_CONEXION };
    }
  }

  function aplicar(resultado: Intento): boolean {
    if (resultado === 'cancelado') return false;
    alAire = resultado === 'ok';
    if (resultado === 'ok') {
      alCambiar({ fase: 'al_aire' });
      if (caido) void reconectar();
      return true;
    }
    soltar();
    alCambiar(resultado === 'terminado' ? { fase: 'terminada' } : { fase: 'fallo', error: resultado.error });
    return false;
  }

  async function reconectar() {
    const mia = ++vuelta;
    alAire = false;
    ocupada = true;
    soltar();
    alCambiar({ fase: 'reconectando' });
    let ultimo: Intento = { error: SIN_CONEXION };
    for (const pausa of esperas) {
      await new Promise<void>((resolve) => {
        espera = setTimeout(resolve, pausa);
      });
      if (mia !== vuelta) return;
      ultimo = await intentar(mia);
      if (ultimo === 'cancelado') return;
      if (ultimo === 'ok' || ultimo === 'terminado') break;
    }
    ocupada = false;
    aplicar(ultimo);
  }

  return {
    async comenzar() {
      if (ocupada || alAire) return alAire;
      const mia = ++vuelta;
      ocupada = true;
      alCambiar({ fase: 'conectando' });
      const resultado = await intentar(mia);
      if (mia === vuelta) ocupada = false;
      return aplicar(resultado);
    },
    async cambiarMedios() {
      const entrada = medios();
      if (entrada) await emisor?.cambiarMedios(entrada);
    },
    encuadrar(ancho, alto) {
      emisor?.encuadrar(ancho, alto);
    },
    detener() {
      vuelta += 1;
      clearTimeout(espera);
      alAire = false;
      ocupada = false;
      soltar();
      alCambiar({ fase: 'inactiva' });
    },
  };
}
