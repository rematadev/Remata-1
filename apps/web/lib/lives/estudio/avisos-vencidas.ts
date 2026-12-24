import type { ReservaVencida, ReservaVendedor } from './types';

const CLAVE = 'remata-estudio-avisos';
const MAXIMO = 100;

type Memoria = { nombres: Record<string, string>; quitados: string[] };

function leer(): Memoria {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Partial<Memoria>;
    return { nombres: guardado.nombres ?? {}, quitados: guardado.quitados ?? [] };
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
  abiertas.forEach((r) => (memoria.nombres[r.id] = r.compradorNombre));
  guardar({ ...memoria, nombres: Object.fromEntries(Object.entries(memoria.nombres).slice(-MAXIMO)) });
}

export function sinQuitar(vencidas: ReservaVencida[]): ReservaVencida[] {
  const { nombres, quitados } = leer();
  return vencidas
    .filter((r) => !quitados.includes(r.id))
    .map((r) => ({ ...r, compradorNombre: r.compradorNombre ?? nombres[r.id] ?? null }));
}

export function quitarAviso(id: string) {
  const memoria = leer();
  guardar({ ...memoria, quitados: [...memoria.quitados, id].slice(-MAXIMO) });
}
