import { leerVerificadas } from '@/lib/identidad/verificadas';
import { LARGO_BUSQUEDA, type MotivoLive, type ResultadoLive } from './types';

type Resultado = { data: unknown; error: { message: string; code?: string } | null };
type Consulta = PromiseLike<Resultado> & {
  select(columnas: string): Consulta;
  eq(columna: string, valor: unknown): Consulta;
  in(columna: string, valores: unknown[]): Consulta;
  order(columna: string, opciones?: { ascending: boolean }): Consulta;
};
export type ClienteBusqueda = {
  from(tabla: string): Consulta;
  rpc(funcion: string, args: Record<string, unknown>): PromiseLike<Resultado>;
};

const MOTIVOS: Record<number, MotivoLive> = { 1: 'tag', 2: 'titulo', 3: 'producto' };

async function filas<T>(consulta: PromiseLike<Resultado>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

/** Null si no se pudieron leer: los lives se muestran igual, sin tags. */
export async function leerTags(cliente: Pick<ClienteBusqueda, 'from'>, liveIds: string[]): Promise<Map<string, string[]> | null> {
  try {
    const tags = await filas<{ live_id: string; tag: string; orden: number }>(
      cliente.from('live_tags').select('live_id, tag, orden').in('live_id', liveIds).order('orden', { ascending: true }),
    );
    const porLive = new Map<string, string[]>();
    for (const t of [...tags].sort((a, b) => a.orden - b.orden)) porLive.set(t.live_id, [...(porLive.get(t.live_id) ?? []), t.tag]);
    return porLive;
  } catch {
    console.error('lives: no se pudieron leer los tags');
    return null;
  }
}

/** Respeta el orden de buscar_lives. */
export async function buscarLives(cliente: ClienteBusqueda, texto: string): Promise<ResultadoLive[]> {
  const q = texto.trim().slice(0, LARGO_BUSQUEDA);
  if (!q) return [];
  const orden = await filas<{ live_id: string; grupo: number }>(cliente.rpc('buscar_lives', { p_q: q }));
  if (!orden.length) return [];
  const ids = orden.map((f) => f.live_id);
  const [lives, tags] = await Promise.all([
    filas<{ id: string; titulo: string; vendedor_id: string }>(cliente.from('lives').select('id, titulo, vendedor_id').in('id', ids)),
    leerTags(cliente, ids),
  ]);
  const vendedorIds = [...new Set(lives.map((l) => l.vendedor_id))];
  const [perfiles, verificadas] = await Promise.all([
    filas<{ id: string; nombre_completo: string }>(
      cliente.from('perfiles_publicos').select('id, nombre_completo').in('id', vendedorIds),
    ),
    leerVerificadas(cliente, vendedorIds),
  ]);
  const porId = new Map(lives.map((l) => [l.id, l]));
  const nombres = new Map(perfiles.map((p) => [p.id, p.nombre_completo]));
  return orden.flatMap(({ live_id, grupo }) => {
    const live = porId.get(live_id);
    if (!live) return [];
    return [{
      id: live.id,
      titulo: live.titulo,
      vendedorNombre: nombres.get(live.vendedor_id) ?? 'Vendedor',
      ...(verificadas.has(live.vendedor_id) ? { vendedorVerificado: true } : {}),
      tags: tags?.get(live.id) ?? [],
      motivo: MOTIVOS[grupo] ?? 'producto',
    }];
  });
}
