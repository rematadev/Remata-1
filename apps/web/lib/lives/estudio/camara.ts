export type FalloCamara = 'permiso' | 'sin_dispositivo' | 'ocupada' | 'no_soportado' | 'otro';

export const MENSAJES_CAMARA: Record<FalloCamara, string> = {
  permiso: 'No tenemos permiso para usar la cámara y el micrófono. Habilitalos en los ajustes del navegador y reintentá.',
  sin_dispositivo: 'No encontramos una cámara y un micrófono. Conectá uno y reintentá.',
  ocupada: 'Otra app está usando la cámara o el micrófono. Cerrala y reintentá.',
  no_soportado: 'Este navegador no permite usar la cámara. Abrí Remata en Chrome o Safari.',
  otro: 'No pudimos abrir la cámara. Reintentá.',
};

export type Eleccion = { camaraId?: string; microfonoId?: string };

const POR_NOMBRE: Record<string, FalloCamara> = {
  NotAllowedError: 'permiso',
  SecurityError: 'permiso',
  NotFoundError: 'sin_dispositivo',
  OverconstrainedError: 'sin_dispositivo',
  NotReadableError: 'ocupada',
};

export function clasificarFalloCamara(error: unknown): FalloCamara {
  return (error instanceof Error && POR_NOMBRE[error.name]) || 'otro';
}

export function restricciones({ camaraId, microfonoId }: Eleccion = {}): MediaStreamConstraints {
  return {
    video: {
      ...(camaraId ? { deviceId: { exact: camaraId } } : { facingMode: 'user' }),
      width: { ideal: 480 },
      height: { ideal: 852 },
    },
    audio: microfonoId ? { deviceId: { exact: microfonoId } } : true,
  };
}
