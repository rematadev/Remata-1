import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createClientMock, revalidatePathMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: createClientMock,
}));

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

import { confirmarEntrega, proponerEntrega } from './actions';
import { initialEntregaActionState } from './action-state';

const ORDEN_ID = '00000000-0000-0000-0000-000000000301';

type RespuestaRpc = { data: unknown; error: { message: string } | null };

// supabase-js implements rpc as a class method that reads this.rest.
class ClienteFalso {
  llamadas: unknown[][] = [];
  respuesta: RespuestaRpc = { data: { ok: true }, error: null };
  usuario: { id: string } | null = { id: 'comp-1' };
  auth = {
    getUser: () => Promise.resolve({ data: { user: this.usuario }, error: null }),
  };
  rest = {
    rpc: (...args: unknown[]): Promise<RespuestaRpc> => {
      this.llamadas.push(args);
      return Promise.resolve(this.respuesta);
    },
  };
  rpc(fn: string, args: object) {
    return this.rest.rpc(fn, args);
  }
}

function formulario(campos: Record<string, string>): FormData {
  const datos = new FormData();
  for (const [clave, valor] of Object.entries(campos)) datos.set(clave, valor);
  return datos;
}

const propuestaValida = {
  ordenId: ORDEN_ID,
  subastaId: 'sub-1',
  modalidad: 'delivery',
  direccion: 'Av. Banzer 123',
  horario: '2026-12-06T15:00:00.000Z',
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
  createClientMock.mockReset();
  revalidatePathMock.mockReset();
});

describe('proponerEntrega', () => {
  it('llama a proponer_entrega como el usuario autenticado y revalida las páginas de la orden', async () => {
    const cliente = new ClienteFalso();
    createClientMock.mockResolvedValue(cliente);

    const estado = await proponerEntrega(initialEntregaActionState, formulario(propuestaValida));

    expect(cliente.llamadas).toEqual([
      ['proponer_entrega', { p_orden_id: ORDEN_ID, p_modalidad: 'delivery', p_direccion: 'Av. Banzer 123', p_horario: '2026-12-06T15:00:00.000Z' }],
    ]);
    expect(estado).toEqual({ status: 'success', message: 'Propuesta enviada. Falta que la otra parte confirme.' });
    expect(revalidatePathMock).toHaveBeenCalledWith('/ordenes/sub-1');
    expect(revalidatePathMock).toHaveBeenCalledWith('/mis-ordenes/sub-1');
  });

  it('envía null en modalidad y dirección para la contrapropuesta del vendedor', async () => {
    const cliente = new ClienteFalso();
    cliente.usuario = { id: 'vend-1' };
    createClientMock.mockResolvedValue(cliente);

    await proponerEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, subastaId: 'sub-1', modalidad: '', direccion: '', horario: '2026-12-06T15:00:00.000Z' }));

    expect(cliente.llamadas).toEqual([
      ['proponer_entrega', { p_orden_id: ORDEN_ID, p_modalidad: null, p_direccion: null, p_horario: '2026-12-06T15:00:00.000Z' }],
    ]);
  });

  it('envía null en modalidad y dirección cuando el formulario del vendedor no los incluye', async () => {
    const cliente = new ClienteFalso();
    cliente.usuario = { id: 'vend-1' };
    createClientMock.mockResolvedValue(cliente);

    // Igual que PropuestaForm para el vendedor: solo ordenId, subastaId y horario.
    const estado = await proponerEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, subastaId: 'sub-1', horario: '2026-12-06T14:30:00.000Z' }));

    expect(cliente.llamadas).toEqual([
      ['proponer_entrega', { p_orden_id: ORDEN_ID, p_modalidad: null, p_direccion: null, p_horario: '2026-12-06T14:30:00.000Z' }],
    ]);
    expect(estado).toEqual({ status: 'success', message: 'Propuesta enviada. Falta que la otra parte confirme.' });
  });

  it('envía null en dirección si solo llega texto en blanco', async () => {
    const cliente = new ClienteFalso();
    cliente.usuario = { id: 'vend-1' };
    createClientMock.mockResolvedValue(cliente);

    await proponerEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, subastaId: 'sub-1', direccion: '   ', horario: '2026-12-06T14:30:00.000Z' }));

    expect(cliente.llamadas).toEqual([
      ['proponer_entrega', { p_orden_id: ORDEN_ID, p_modalidad: null, p_direccion: null, p_horario: '2026-12-06T14:30:00.000Z' }],
    ]);
  });

  it('devuelve el error de negocio de la RPC sin cambios y no revalida', async () => {
    const cliente = new ClienteFalso();
    cliente.respuesta = { data: { ok: false, error: 'El comprador tiene que hacer la primera propuesta de entrega.' }, error: null };
    createClientMock.mockResolvedValue(cliente);

    const estado = await proponerEntrega(initialEntregaActionState, formulario(propuestaValida));

    expect(estado).toEqual({ status: 'error', message: 'El comprador tiene que hacer la primera propuesta de entrega.' });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('traduce un error técnico de la RPC a un mensaje genérico', async () => {
    const cliente = new ClienteFalso();
    cliente.respuesta = { data: null, error: { message: 'permission denied for function proponer_entrega' } };
    createClientMock.mockResolvedValue(cliente);

    const estado = await proponerEntrega(initialEntregaActionState, formulario(propuestaValida));

    expect(estado).toEqual({ status: 'error', message: 'No pudimos guardar la propuesta. Intentá de nuevo.' });
  });

  it('traduce una respuesta inesperada a un mensaje genérico', async () => {
    const cliente = new ClienteFalso();
    cliente.respuesta = { data: 'raro', error: null };
    createClientMock.mockResolvedValue(cliente);

    const estado = await proponerEntrega(initialEntregaActionState, formulario(propuestaValida));

    expect(estado).toEqual({ status: 'error', message: 'No pudimos guardar la propuesta. Intentá de nuevo.' });
  });

  it('valida con zod antes de llamar a la RPC', async () => {
    const cliente = new ClienteFalso();
    createClientMock.mockResolvedValue(cliente);

    const estado = await proponerEntrega(initialEntregaActionState, formulario({ ...propuestaValida, horario: '2026-12-01T10:00:00.000Z' }));

    expect(estado).toEqual({ status: 'error', message: 'El horario tiene que ser en el futuro.' });
    expect(cliente.llamadas).toEqual([]);
  });

  it('exige sesión iniciada', async () => {
    const cliente = new ClienteFalso();
    cliente.usuario = null;
    createClientMock.mockResolvedValue(cliente);

    const estado = await proponerEntrega(initialEntregaActionState, formulario(propuestaValida));

    expect(estado).toEqual({ status: 'error', message: 'Necesitás iniciar sesión.' });
    expect(cliente.llamadas).toEqual([]);
  });

  it('en mock mode (sin Supabase) devuelve un error claro', async () => {
    createClientMock.mockResolvedValue(null);

    const estado = await proponerEntrega(initialEntregaActionState, formulario({ ...propuestaValida, ordenId: '' }));

    expect(estado).toEqual({ status: 'error', message: 'No hay conexión con Supabase en este entorno.' });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe('confirmarEntrega', () => {
  it('llama a confirmar_entrega y revalida las páginas de la orden', async () => {
    const cliente = new ClienteFalso();
    cliente.usuario = { id: 'vend-1' };
    cliente.respuesta = { data: { ok: true, confirmado: true }, error: null };
    createClientMock.mockResolvedValue(cliente);

    const estado = await confirmarEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, subastaId: 'sub-1', revision: '3' }));

    expect(cliente.llamadas).toEqual([['confirmar_entrega', { p_orden_id: ORDEN_ID, p_revision: 3 }]]);
    expect(estado).toEqual({ status: 'success', message: 'Horario confirmado por ambas partes.' });
    expect(revalidatePathMock).toHaveBeenCalledWith('/ordenes/sub-1');
    expect(revalidatePathMock).toHaveBeenCalledWith('/mis-ordenes/sub-1');
  });

  it('devuelve el error de negocio de la RPC sin cambios', async () => {
    const cliente = new ClienteFalso();
    cliente.respuesta = { data: { ok: false, error: 'Ya confirmaste esta propuesta. Falta la otra parte.' }, error: null };
    createClientMock.mockResolvedValue(cliente);

    const estado = await confirmarEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, subastaId: 'sub-1', revision: '3' }));

    expect(estado).toEqual({ status: 'error', message: 'Ya confirmaste esta propuesta. Falta la otra parte.' });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('traduce un error técnico a un mensaje genérico', async () => {
    const cliente = new ClienteFalso();
    cliente.respuesta = { data: null, error: { message: 'boom' } };
    createClientMock.mockResolvedValue(cliente);

    const estado = await confirmarEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, subastaId: 'sub-1', revision: '3' }));

    expect(estado).toEqual({ status: 'error', message: 'No pudimos confirmar el horario. Intentá de nuevo.' });
  });

  it('rechaza una orden inválida sin llamar a la RPC', async () => {
    const cliente = new ClienteFalso();
    createClientMock.mockResolvedValue(cliente);

    const estado = await confirmarEntrega(initialEntregaActionState, formulario({ ordenId: 'x', subastaId: 'sub-1' }));

    expect(estado).toEqual({ status: 'error', message: 'Orden inválida.' });
    expect(cliente.llamadas).toEqual([]);
  });

  it('en mock mode (sin Supabase) devuelve un error claro', async () => {
    createClientMock.mockResolvedValue(null);

    const estado = await confirmarEntrega(initialEntregaActionState, formulario({ ordenId: '', subastaId: 'sub-1' }));

    expect(estado).toEqual({ status: 'error', message: 'No hay conexión con Supabase en este entorno.' });
  });
});

describe('órdenes de live (sin subasta)', () => {
  it('proponer y confirmar revalidan la página de la orden por su id', async () => {
    createClientMock.mockResolvedValue(new ClienteFalso());
    const campos: Record<string, string> = { ...propuestaValida };
    delete campos.subastaId;

    expect((await proponerEntrega(initialEntregaActionState, formulario(campos))).status).toBe('success');
    expect((await confirmarEntrega(initialEntregaActionState, formulario({ ordenId: ORDEN_ID, revision: '1' }))).status).toBe('success');
    expect(revalidatePathMock.mock.calls).toEqual([[`/ordenes/live/${ORDEN_ID}`], [`/ordenes/live/${ORDEN_ID}`]]);
  });
});
