type Conexion = {
  connect(): void;
  disconnect(code?: number, reason?: string): Promise<unknown>;
  getChannels(): unknown[];
};

export const ESPERA_CIERRE_MS = 5000;
const preparadas = new WeakSet<Conexion>();

/**
 * Al quitar el último canal, supabase-js cierra el socket, pero durante el cierre sigue figurando
 * conectado: un canal abierto en ese momento se pierde sin aviso. Pasa al navegar entre dos
 * pantallas con Realtime. Acá el socket se cierra recién si nadie lo usa por unos segundos.
 */
export function conservarConexion(conexion: Conexion) {
  if (preparadas.has(conexion)) return;
  preparadas.add(conexion);
  const cerrar = conexion.disconnect.bind(conexion);
  let espera: ReturnType<typeof setTimeout> | undefined;
  conexion.disconnect = async (code, reason) => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (conexion.getChannels().length) return;
      void cerrar(code, reason).then(() => {
        // Un canal abierto justo durante el cierre necesita un socket nuevo.
        if (conexion.getChannels().length) conexion.connect();
      });
    }, ESPERA_CIERRE_MS);
    return 'ok';
  };
}
