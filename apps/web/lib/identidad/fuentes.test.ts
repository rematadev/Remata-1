import { describe, expect, it, vi } from 'vitest';
import { buscarLives, type ClienteBusqueda } from '@/lib/lives/buscar/consultar';

function cliente(verificadas: string[]) {
  const filas: Record<string, unknown[]> = {
    lives: [{ id: 'l1', titulo: 'Uno', vendedor_id: 'v1' }, { id: 'l2', titulo: 'Dos', vendedor_id: 'v2' }],
    live_tags: [],
    perfiles_publicos: [{ id: 'v1', nombre_completo: 'Ana' }, { id: 'v2', nombre_completo: 'Beto' }],
  };
  const consulta = (tabla: string) => {
    const q = {
      select: () => q, eq: () => q, in: () => q, order: () => q,
      then: (fn: (r: unknown) => unknown) => Promise.resolve({ data: filas[tabla], error: null }).then(fn),
    };
    return q;
  };
  const rpc = vi.fn(async (funcion: string) => ({
    data: funcion === 'buscar_lives' ? [{ live_id: 'l1', grupo: 1 }, { live_id: 'l2', grupo: 1 }] : verificadas,
    error: null,
  }));
  return { from: consulta, rpc };
}

describe('búsqueda de lives', () => {
  it('marca solo al vendedor verificado, con una única consulta para toda la lista', async () => {
    const falso = cliente(['v2']);
    const lives = await buscarLives(falso as unknown as ClienteBusqueda, 'bebé');
    expect(lives.map((l) => l.vendedorVerificado)).toEqual([undefined, true]);
    expect(falso.rpc.mock.calls.filter(([f]) => f === 'cuentas_verificadas')).toHaveLength(1);
  });
});
