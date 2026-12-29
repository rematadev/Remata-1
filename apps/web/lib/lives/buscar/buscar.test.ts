import { describe, expect, it, vi } from 'vitest';
import type { Live } from '@/lib/lives/feed/types';
import { buscarLives, leerTags, type ClienteBusqueda } from './consultar';
import { buscarEnLives } from './mock';

type Filas = Record<string, Record<string, unknown>[]>;

function cliente(filas: Filas, rpc: unknown, fallan: string[] = []) {
  const columnas: string[] = [];
  const falso = {
    from(tabla: string) {
      let datos = [...(filas[tabla] ?? [])];
      const q = {
        select: (c: string) => (columnas.push(`${tabla}: ${c}`), q),
        eq: () => q,
        in: (c: string, v: unknown[]) => ((datos = datos.filter((f) => v.includes(f[c]))), q),
        order: () => q,
        then: (fn: (r: unknown) => unknown) =>
          Promise.resolve(fallan.includes(tabla) ? { data: null, error: { message: 'x' } } : { data: datos, error: null }).then(fn),
      };
      return q;
    },
    rpc: vi.fn(async () => (fallan.includes('rpc') ? { data: null, error: { message: 'x' } } : { data: rpc, error: null })),
  };
  return { falso: falso as unknown as ClienteBusqueda, rpc: falso.rpc, columnas };
}

const FILAS: Filas = {
  lives: [{ id: 'a', titulo: 'Uno', vendedor_id: 'v' }, { id: 'b', titulo: 'Dos', vendedor_id: 'v' }, { id: 'c', titulo: 'Tres', vendedor_id: 'w' }],
  perfiles_publicos: [{ id: 'v', nombre_completo: 'Valeria' }],
  live_tags: [{ live_id: 'b', tag: 'Niños', orden: 2 }, { live_id: 'b', tag: 'Bebé', orden: 1 }],
};
const FILAS_RPC = [{ live_id: 'b', grupo: 1 }, { live_id: 'c', grupo: 2 }, { live_id: 'oculto', grupo: 2 }, { live_id: 'a', grupo: 3 }];

describe('buscarLives', () => {
  it('respeta el orden de buscar_lives, con motivo, vendedor y tags en orden', async () => {
    const { falso, rpc, columnas } = cliente(FILAS, FILAS_RPC);
    expect(await buscarLives(falso, '  bebé ')).toEqual([
      { id: 'b', titulo: 'Dos', vendedorNombre: 'Valeria', tags: ['Bebé', 'Niños'], motivo: 'tag' },
      { id: 'c', titulo: 'Tres', vendedorNombre: 'Vendedor', tags: [], motivo: 'titulo' },
      { id: 'a', titulo: 'Uno', vendedorNombre: 'Valeria', tags: [], motivo: 'producto' },
    ]);
    expect(rpc).toHaveBeenCalledWith('buscar_lives', { p_q: 'bebé' });
    expect(columnas).toContain('live_tags: live_id, tag, orden');
  });

  it('sin texto no consulta nada', async () => {
    const { falso, rpc } = cliente(FILAS, []);
    expect(await buscarLives(falso, '   ')).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('falla si falla la búsqueda, pero no si fallan los tags', async () => {
    await expect(buscarLives(cliente(FILAS, [], ['rpc']).falso, 'x')).rejects.toThrow();
    const sinTags = await buscarLives(cliente(FILAS, [{ live_id: 'b', grupo: 1 }], ['live_tags']).falso, 'bebé');
    expect(sinTags).toMatchObject([{ id: 'b', tags: [] }]);
  });

  it('leerTags avisa con null cuando no puede leer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await leerTags(cliente(FILAS, [], ['live_tags']).falso, ['b'])).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('búsqueda de muestra', () => {
  const live = (id: string, titulo: string, tags: string[], productos: string[] = [], estado = 'en_vivo') =>
    ({ id, titulo, tags, estado, vendedorNombre: `V ${id}`, productos: productos.map((t) => ({ titulo: t, estado: 'disponible' })) }) as unknown as Live;
  const lives = [
    live('producto', 'Ofertas', [], ['Ropa de bebés']),
    live('titulo', 'Cosas de bebe', []),
    live('tag', 'Ofertas', ['#BEBE']),
    live('mixto', 'Ropa', ['Bebé']),
    live('fin', 'Bebé', ['Bebé'], [], 'finalizado'),
  ];

  it('agrupa por tag, título y producto, exigiendo todas las palabras', () => {
    expect(buscarEnLives(lives, 'bebés').map((r) => [r.id, r.motivo])).toEqual([
      ['tag', 'tag'], ['mixto', 'tag'], ['titulo', 'titulo'], ['producto', 'producto'],
    ]);
    expect(buscarEnLives(lives, 'ropa bebé').map((r) => [r.id, r.motivo])).toEqual([['mixto', 'titulo'], ['producto', 'producto']]);
    expect(buscarEnLives(lives, 'bebito')).toEqual([]);
    expect(buscarEnLives(lives, 'de')).toEqual([]);
  });

  it('no usa productos vendidos', () => {
    const vendido = live('v', 'Ofertas', [], ['Cuna']);
    vendido.productos[0]!.estado = 'vendido';
    expect(buscarEnLives([vendido], 'cuna')).toEqual([]);
  });
});
