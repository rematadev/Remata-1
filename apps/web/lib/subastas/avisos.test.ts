import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock, revalidatePath } = vi.hoisted(() => ({ createClientMock: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: createClientMock }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/navigation', () => ({
  RedirectType: { replace: 'replace' },
  redirect: (url: string) => { throw Error(url); },
}));

import { getAvisosSinLeer, textoRetirada } from './avisos';
import { marcarAvisoLeido } from './actions-avisos';
import { crearSupabaseFalso } from './supabase-falso.test-helper';

const fila = { id: 'av-1', usuario_id: 'comp-1', subasta_id: 'sub-1', mensaje: 'Se vendió en un live.', leido_en: null };

function formulario(tab?: string) {
  const form = new FormData();
  form.set('avisoId', 'av-1');
  if (tab) form.set('tab', tab);
  return form;
}

afterEach(() => {
  createClientMock.mockReset();
  revalidatePath.mockReset();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('avisos a postores', () => {
  it.each([
    ['Remata canceló la subasta de "Mesa".', 'Remata canceló esta subasta'],
    ['Remata ocultó la subasta de "Mesa". Tu puja ya no cuenta.', 'Remata ocultó esta subasta. Tu puja ya no cuenta.'],
  ])('dice qué pasó, sin el título: %s', (mensaje, texto) => {
    expect(textoRetirada(mensaje)).toBe(texto);
  });

  it('trae solo los avisos propios sin leer', async () => {
    createClientMock.mockResolvedValue(crearSupabaseFalso({
      avisos_postores: [fila, { ...fila, id: 'leido', leido_en: '2026-01-01' }, { ...fila, id: 'ajeno', usuario_id: 'x' }],
    }));
    expect(await getAvisosSinLeer('comp-1')).toEqual([{ id: 'av-1', subastaId: 'sub-1', mensaje: 'Se vendió en un live.' }]);
  });

  it('marca como leído con marcar_aviso_leido y refresca Mis pujas', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    createClientMock.mockResolvedValue({ rpc });
    await expect(marcarAvisoLeido(formulario())).rejects.toThrow(/^\/mis-ordenes\?tab=pujando$/);
    expect(rpc).toHaveBeenCalledWith('marcar_aviso_leido', { p_aviso_id: 'av-1' });
    expect(revalidatePath).toHaveBeenCalledWith('/mis-ordenes');
  });

  it.each([
    ['ganadas', '/mis-ordenes?tab=ganadas'],
    ['https://otro.example', '/mis-ordenes?tab=pujando'],
  ])('al marcar vuelve sin el error a la pestaña actual (%s)', async (tab, destino) => {
    createClientMock.mockResolvedValue({ rpc: async () => ({ data: { ok: true }, error: null }) });
    await expect(marcarAvisoLeido(formulario(tab))).rejects.toThrow(new Error(destino));
  });

  it('al fallar conserva la pestaña', async () => {
    createClientMock.mockResolvedValue(null);
    await expect(marcarAvisoLeido(formulario('ganadas'))).rejects.toThrow(new Error('/mis-ordenes?tab=ganadas&aviso=error'));
  });

  it('si la lectura falla devuelve null, no una lista vacía', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createClientMock.mockResolvedValue(crearSupabaseFalso({}, undefined, ['avisos_postores']));
    expect(await getAvisosSinLeer('comp-1')).toBeNull();
  });

  it('sin variables de Supabase en producción no inventa avisos', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    createClientMock.mockResolvedValue(null);
    const { MOCK_AVISOS } = await import('@/lib/mocks/data');
    expect(await getAvisosSinLeer(MOCK_AVISOS[0]!.usuarioId)).toBeNull();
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
