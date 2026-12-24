// Doble en memoria del cliente Supabase para los tests de lives.
export type FilaLive = { id: string; vendedor_id: string; estado: string; playback_url: string | null };
export type FilaCanal = { live_id: string; channel_arn: string; stream_key: string; ingest_endpoint: string; limpieza_fallida_en?: string | null };

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

export function crearFakeDb(inicial: { lives?: FilaLive[]; canales?: FilaCanal[] } = {}) {
  const tablas: Record<string, Record<string, unknown>[]> = {
    lives: (inicial.lives ?? []).map((f) => ({ ...f })),
    live_canales: (inicial.canales ?? []).map((f) => ({ ...f })),
  };
  /** 'tabla.operacion' que devuelve error. */
  const fallos = new Set<string>();
  /** 'tabla.operacion' que se guarda pero responde con error, como una conexión cortada. */
  const respuestasPerdidas = new Set<string>();

  /** 'tabla.operacion' que la base rechaza con código: seguro que no se guardó. */
  const rechazos = new Set<string>();
  /** 'tabla.operacion' que se guarda pero responde 23505, como un insert repetido. */
  const repetidos = new Set<string>();
  /** 'tabla.operacion' que responde con error y se guarda recién con confirmarTardios(). */
  const tardios = new Set<string>();
  const enVuelo: (() => void)[] = [];
  const confirmarTardios = () => enVuelo.splice(0).forEach((guardar) => guardar());

  function from(tabla: string) {
    let operacion = 'select';
    let cambios: Record<string, unknown> = {};
    let columnas = '';
    let limite = Infinity;
    let unica = false;
    let orden: string | null = null;
    const filtros: ((fila: Record<string, unknown>) => boolean)[] = [];
    const estadoDelLive = (fila: Record<string, unknown>) =>
      tablas.lives?.find((l) => l.id === fila.live_id)?.estado;

    function ejecutar(): Respuesta {
      if (fallos.has(`${tabla}.${operacion}`)) return { data: null, error: { message: 'fallo simulado' } };
      if (rechazos.has(`${tabla}.${operacion}`)) return { data: null, error: { code: '42501', message: 'rechazado' } };
      const filas = tablas[tabla] ?? [];
      if (operacion === 'insert') {
        if (filas.some((f) => f.live_id === cambios.live_id)) {
          return { data: null, error: { code: '23505', message: 'duplicate key' } };
        }
        const nueva = { ...cambios };
        if (tardios.has(`${tabla}.insert`)) {
          // La PK también rechaza la confirmación tardía.
          enVuelo.push(() => { if (!filas.some((f) => f.live_id === nueva.live_id)) filas.push(nueva); });
          return { data: null, error: { code: '', message: 'tiempo agotado' } };
        }
        filas.push(nueva);
        if (repetidos.has(`${tabla}.insert`)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        const perdida = respuestasPerdidas.has(`${tabla}.insert`);
        return { data: null, error: perdida ? { code: '', message: 'conexión cortada' } : null };
      }
      const elegidas = filas.filter((f) => filtros.every((p) => p(f)));
      const campo = orden;
      // Ascendente con nulos primero, el único orden que usa el código.
      if (campo) elegidas.sort((a, b) => String(a[campo] ?? '').localeCompare(String(b[campo] ?? '')));
      elegidas.splice(limite);
      if (operacion === 'update') elegidas.forEach((f) => Object.assign(f, cambios));
      if (operacion === 'delete') tablas[tabla] = filas.filter((f) => !elegidas.includes(f));
      const data = elegidas.map((f) =>
        columnas.includes('lives!inner') ? { ...f, lives: { estado: estadoDelLive(f) } } : { ...f },
      );
      return { data: unica ? (data[0] ?? null) : data, error: null };
    }

    const consulta = {
      select(c = '*') { columnas = c; return consulta; },
      insert(fila: Record<string, unknown>) { operacion = 'insert'; cambios = fila; return consulta; },
      update(fila: Record<string, unknown>) { operacion = 'update'; cambios = fila; return consulta; },
      delete() { operacion = 'delete'; return consulta; },
      eq(campo: string, valor: unknown) {
        filtros.push((f) => (campo === 'lives.estado' ? estadoDelLive(f) : f[campo]) === valor);
        return consulta;
      },
      neq(campo: string, valor: unknown) { filtros.push((f) => f[campo] !== valor); return consulta; },
      order(campo: string) { orden = campo; return consulta; },
      limit(n: number) { limite = n; return consulta; },
      maybeSingle() { unica = true; return consulta; },
      then<T>(resolver: (r: Respuesta) => T) { return Promise.resolve(ejecutar()).then(resolver); },
    };
    return consulta;
  }

  return { from, tablas, fallos, respuestasPerdidas, rechazos, repetidos, tardios, confirmarTardios };
}
