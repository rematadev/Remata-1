import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock, revalidatePath } = vi.hoisted(() => ({ createClientMock: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: createClientMock }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); } }));

import { getAvisosSinLeer } from './avisos';
import { marcarAvisoLeido } from './actions-avisos';
import { crearSupabaseFalso } from './supabase-falso.test-helper';

const fila = { id: 'av-1', usuario_id: 'comp-1', subasta_id: 'sub-1', mensaje: 'Se vendió en un live.', leido_en: null };

function formulario() {
  const form = new FormData();
  form.set('avisoId', 'av-1');
  return form;
}

afterEach(() => {
  createClientMock.mockReset();
  revalidatePath.mockReset();
});

describe('avisos a postores', () => {
  it('trae solo los avisos propios sin leer', async () => {
    createClientMock.mockResolvedValue(crearSupabaseFalso({
      avisos_postores: [fila, { ...fila, id: 'leido', leido_en: '2026-01-01' }, { ...fila, id: 'ajeno', usuario_id: 'x' }],
    }));
    expect(await getAvisosSinLeer('comp-1')).toEqual([{ id: 'av-1', subastaId: 'sub-1', mensaje: 'Se vendió en un live.' }]);
  });

  it('marca como leído con marcar_aviso_leido y refresca Mis pujas', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    createClientMock.mockResolvedValue({ rpc });
    await marcarAvisoLeido(formulario());
    expect(rpc).toHaveBeenCalledWith('marcar_aviso_leido', { p_aviso_id: 'av-1' });
    expect(revalidatePath).toHaveBeenCalledWith('/mis-ordenes');
  });

  it.each([
    ['la RPC lo rechaza', { rpc: async () => ({ data: { ok: false }, error: null }) }],
    ['no hay Supabase', null],
  ])('informa el fallo cuando %s', async (_, cliente) => {
    createClientMock.mockResolvedValue(cliente);
    await expect(marcarAvisoLeido(formulario())).rejects.toThrow('/mis-ordenes?aviso=error');
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
