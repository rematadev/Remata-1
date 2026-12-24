import type { ReservaVencida, ReservaVendedor } from './types';

const CLAVE = 'remata-estudio-avisos';
const MAXIMO = 100;
// Los avisos cubren las últimas 24 h: pasado eso el nombre no se guarda más.
const VIGENCIA_MS = 25 * 3_600_000;

type Memoria = { nombres: Record<string, { nombre: string; visto: number }>; quitados: string[] };

function leer(): Memoria {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Partial<Memoria>;
    const vigentes = Object.entries(guardado.nombres ?? {}).filter(([, n]) => Date.now() - n.visto < VIGENCIA_MS);
    return { nombres: Object.fromEntries(vigentes), quitados: guardado.quitados ?? [] };
  } catch (error) {
    console.warn('estudio: no se pudo leer lo guardado', error instanceof Error ? error.name : error);
    return { nombres: {}, quitados: [] };
  }
}

function guardar(memoria: Memoria) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(memoria));
  } catch (error) {
    console.warn('estudio: no se pudo guardar', error instanceof Error ? error.name : error);
  }
}

// La base borra el nombre del comprador al cerrar la reserva: se recuerda mientras está abierta.
export function recordarNombres(abiertas: ReservaVendedor[]) {
  if (!abiertas.length) return;
  const memoria = leer();
  abiertas.forEach((r) => (memoria.nombres[r.id] = { nombre: r.compradorNombre, visto: Date.now() }));
  guardar({ ...memoria, nombres: Object.fromEntries(Object.entries(memoria.nombres).slice(-MAXIMO)) });
}

export function sinQuitar(vencidas: ReservaVencida[]): ReservaVencida[] {
  const memoria = leer();
  const { nombres, quitados } = memoria;
  guardar(memoria);
  return vencidas
    .filter((r) => !quitados.includes(r.id))
    .map((r) => ({ ...r, compradorNombre: r.compradorNombre ?? nombres[r.id]?.nombre ?? null }));
}

export function quitarAviso(id: string) {
  const memoria = leer();
  guardar({ ...memoria, quitados: [...memoria.quitados, id].slice(-MAXIMO) });
}
