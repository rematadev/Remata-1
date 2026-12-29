import { describe, expect, it, vi } from 'vitest';
import { crearFuenteSupabase, type ClienteLives } from './fuente-supabase';

function cliente(fallanTags: boolean) {
  const filas: Record<string, Record<string, unknown>[]> = {
    lives: [{ id: 'l1', vendedor_id: 'v1', titulo: 'Uno', estado: 'en_vivo', mensajes_ocultos: [] }],
    live_tags: [{ live_id: 'l1', tag: 'Bebé', orden: 1 }],
  };
  return {
    from(tabla: string) {
      const q = {
        select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
        then: (fn: (r: unknown) => unknown, no?: (e: unknown) => unknown) =>
          Promise.resolve(tabla === 'live_tags' && fallanTags ? { data: null, error: { message: 'x' } } : { data: filas[tabla] ?? [], error: null }).then(fn, no),
      };
      return q;
    },
  } as unknown as ClienteLives;
}

describe('tags en el feed', () => {
  it('cada live trae sus tags', async () => {
    const [live] = await crearFuenteSupabase(cliente(false), null).listar();
    expect(live!.tags).toEqual(['Bebé']);
  });

  it('si no se pueden leer, el feed muestra los lives igual', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const [live] = await crearFuenteSupabase(cliente(true), null).listar();
    expect(live!.id).toBe('l1');
    expect(live!.tags).toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
