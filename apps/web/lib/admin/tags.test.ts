import { beforeEach, describe, expect, it, vi } from 'vitest';
import { explicarRechazo } from './rechazos';
import { quitarTagLive } from './tags';

const mocks = vi.hoisted(() => ({ admin: vi.fn(), quitar: vi.fn(), revalidar: vi.fn() }));
vi.mock('./consultas', () => ({ consultasAdmin: mocks.admin }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidar }));

const ID = '11111111-1111-4111-8111-111111111111';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue({ quitarTag: mocks.quitar });
  mocks.quitar.mockResolvedValue({ data: { ok: true }, error: null });
});

describe('quitarTagLive', () => {
  it('quita el tag y actualiza la página', async () => {
    expect(await quitarTagLive(ID, 'iphon')).toEqual({ ok: true });
    expect(mocks.quitar).toHaveBeenCalledWith(ID, 'iphon');
    expect(mocks.revalidar).toHaveBeenCalledWith('/admin/tags');
  });

  it('rechaza a quien no es administrador y datos inválidos', async () => {
    mocks.admin.mockResolvedValue(null);
    expect((await quitarTagLive(ID, 'x')).ok).toBe(false);
    expect((await quitarTagLive('nada', 'x')).ok).toBe(false);
    expect(mocks.quitar).not.toHaveBeenCalled();
  });

  it.each(['ES_PROPIA', 'NO_AUTORIZADO'])('explica el rechazo %s', async (codigo) => {
    mocks.quitar.mockResolvedValue({ data: { ok: false, codigo, error: 'No.' }, error: null });
    expect(await quitarTagLive(ID, 'x')).toEqual({ ok: false, error: 'No.', nota: explicarRechazo(codigo) });
    expect(explicarRechazo(codigo)).toContain('equipo');
  });

  it('devuelve el mensaje de la base o uno genérico', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.quitar.mockResolvedValue({ data: { ok: false, error: 'No estás autorizado.' }, error: null });
    expect(await quitarTagLive(ID, 'x')).toEqual({ ok: false, error: 'No estás autorizado.' });
    mocks.quitar.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await quitarTagLive(ID, 'x')).toEqual({ ok: false, error: 'No pudimos quitar el tag. Intentá de nuevo.' });
    mocks.admin.mockRejectedValue(new Error('x'));
    expect(await quitarTagLive(ID, 'x')).toEqual({ ok: false, error: 'No pudimos quitar el tag. Intentá de nuevo.' });
    vi.restoreAllMocks();
  });
});
