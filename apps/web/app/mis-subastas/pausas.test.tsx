import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Pausas from './pausas';
import { resolverPausa } from './resolver-pausa';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); } }));
const id = '00000000-0000-4000-8000-000000002004';

it('offers both decisions and all seven durations', async () => {
  rpc.mockResolvedValueOnce({ data: [{ id, titulo: 'Bicicleta', precio_base: 100, moneda: 'BOB' }] });
  const html = renderToStaticMarkup(await Pausas());
  expect(rpc).toHaveBeenCalledWith('mis_pausas');
  for (const text of ['Bicicleta', 'Archivar', 'Empezar una subasta nueva', '100', 'BOB']) expect(html).toContain(text);
  expect(Array.from(html.matchAll(/<option value="(\d+)"/g), m => m[1])).toEqual(['1','3','6','12','24','72','168']);
});

it('no button carries the decision in its name: the browser loses it on the way to the action', async () => {
  rpc.mockResolvedValueOnce({ data: [{ id, titulo: 'Bicicleta', precio_base: 100, moneda: 'BOB' }] });
  const html = renderToStaticMarkup(await Pausas());
  expect(html).not.toContain('name="accion"');
});

it.each(['archivar','reiniciar'])('submits %s as the signed-in seller', async accion => {
  const form = new FormData();
  form.set('id', id);
  form.set('horas', '72');
  rpc.mockResolvedValueOnce({ data: id });
  await expect(resolverPausa(accion as 'archivar' | 'reiniciar', form)).rejects.toThrow(accion === 'archivar' ? '/mis-subastas?pausa=archivada' : `/subastas/${id}`);
  expect(rpc).toHaveBeenLastCalledWith('resolver_pausa', { p_subasta_id: id, p_accion: accion, p_horas: accion === 'archivar' ? null : 72 });
});
