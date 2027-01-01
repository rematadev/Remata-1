import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buscarParaEquipo, guardarEnEquipo, quitarDelEquipo } from './equipo';

const mocks = vi.hoisted(() => ({ admin: vi.fn(), buscar: vi.fn(), guardar: vi.fn(), quitar: vi.fn(), revalidar: vi.fn() }));
vi.mock('./consultas', () => ({ consultasAdmin: mocks.admin }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidar }));

const ID = '11111111-1111-4111-8111-111111111111';
const SIN_SABER = 'No sabemos si se guardó. Actualizamos la lista: revisala antes de volver a intentar.';
const bien = { data: { ok: true }, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.admin.mockResolvedValue({ buscarParaEquipo: mocks.buscar, guardarEnEquipo: mocks.guardar, quitarDelEquipo: mocks.quitar });
  mocks.guardar.mockResolvedValue(bien);
  mocks.quitar.mockResolvedValue(bien);
});

describe('equipo', () => {
  it('manda lo elegido y actualiza la lista', async () => {
    expect(await guardarEnEquipo(ID, ['moderador', 'pagos'], 'Cuida lives')).toEqual({ ok: true });
    expect(mocks.guardar).toHaveBeenCalledWith(ID, ['moderador', 'pagos'], 'Cuida lives');
    expect(await quitarDelEquipo(ID, 'Ya no está')).toEqual({ ok: true });
    expect(mocks.quitar).toHaveBeenCalledWith(ID, 'Ya no está');
    expect(mocks.revalidar.mock.calls).toEqual([['/admin/equipo'], ['/admin/equipo']]);
  });

  it.each([
    ['NO_AUTORIZADO', 'No podés hacer esto. Revisá que sigas siendo Dueño.'],
    ['NO_ENCONTRADA', 'No encontramos esa cuenta. Revisá la lista.'],
    ['NIVELES_INVALIDOS', 'Elegí Dueño solo, o Moderador de Remata y Pagos y soporte.'],
    ['MOTIVO_INVALIDO', 'Escribí un motivo de 1 a 500 caracteres.'],
    ['ULTIMO_DUENO', 'Tiene que quedar al menos un Dueño. Nombrá otro antes.'],
    ['CUENTA_RESTRINGIDA', 'Esa cuenta está suspendida o en revisión: primero hay que reactivarla.'],
    ['OTRO', SIN_SABER],
  ])('traduce %s', async (codigo, error) => {
    mocks.guardar.mockResolvedValue({ data: { ok: false, codigo }, error: null });
    mocks.quitar.mockResolvedValue({ data: { ok: false, codigo }, error: null });
    expect(await guardarEnEquipo(ID, ['dueno'], 'x')).toEqual({ ok: false, error });
    expect(await quitarDelEquipo(ID, 'x')).toEqual({ ok: false, error });
  });

  it('sin respuesta no asegura nada y actualiza la lista', async () => {
    mocks.guardar.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await guardarEnEquipo(ID, ['dueno'], 'x')).toEqual({ ok: false, error: SIN_SABER });
    mocks.quitar.mockRejectedValue(new Error('x'));
    expect(await quitarDelEquipo(ID, 'x')).toEqual({ ok: false, error: SIN_SABER });
    expect(mocks.revalidar).toHaveBeenCalledTimes(2);
  });

  it('sin permiso o con un id que no es válido no llama a la base', async () => {
    expect((await guardarEnEquipo('nada', ['dueno'], 'x')).ok).toBe(false);
    mocks.admin.mockResolvedValue(null);
    expect((await quitarDelEquipo(ID, 'x')).ok).toBe(false);
    expect(mocks.guardar).not.toHaveBeenCalled();
    expect(mocks.quitar).not.toHaveBeenCalled();
  });

  it('busca por usuario', async () => {
    const usuarios = [{ id: ID, nombre: 'Marisol', usuario: 'marisol.g', en_equipo: false }];
    mocks.buscar.mockResolvedValue({ data: { ok: true, usuarios }, error: null });
    expect(await buscarParaEquipo('mari')).toEqual({ ok: true, usuarios });
    expect(mocks.buscar).toHaveBeenCalledWith('mari');
    mocks.buscar.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await buscarParaEquipo('mari')).toEqual({ ok: false, error: 'No pudimos buscar. Intentá de nuevo.' });
  });
});
