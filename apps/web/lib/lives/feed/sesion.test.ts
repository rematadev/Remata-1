import { describe, expect, it, vi } from 'vitest';
import { crearFuenteSupabase, type ClienteLives } from './fuente-supabase';
import { SesionPerdida } from './types';

type Usuario = { data: { user: { id: string } | null }; error: { name: string; status?: number; message: string } | null };

function falso(usuario: Usuario, filas: Record<string, unknown[]> = {}) {
  let alSesion: (e: string, s: unknown) => void = () => {};
  const consulta = (tabla: string) => {
    const q = {
      select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
      then: (fn: (r: unknown) => unknown) => Promise.resolve({ data: filas[tabla] ?? [], error: null }).then(fn),
    };
    return q;
  };
  const canal = { on: () => canal, subscribe: () => canal };
  const cliente = {
    from: vi.fn(consulta),
    rpc: vi.fn(),
    channel: () => canal,
    removeChannel: vi.fn(),
    realtime: { setAuth: async () => {} },
    auth: {
      getUser: vi.fn(async () => usuario),
      onAuthStateChange: (fn: (e: string, s: unknown) => void) => {
        alSesion = fn;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  };
  const fuente = crearFuenteSupabase(cliente as unknown as ClienteLives, 'yo');
  return { fuente, cliente, sesion: (e: string, s: unknown) => alSesion(e, s) };
}

const yo: Usuario = { data: { user: { id: 'yo' } }, error: null };
const sin = (name: string, status?: number): Usuario => ({ data: { user: null }, error: { name, status, message: name } });

describe('sesión de la fuente Supabase', () => {
  it.each([
    ['no hay sesión', sin('AuthSessionMissingError', 400)],
    ['el token de renovación no sirve', sin('AuthApiError', 400)],
    ['fue revocada', sin('AuthApiError', 403)],
    ['es de otra persona', { data: { user: { id: 'otra' } }, error: null }],
  ])('si %s no lee reservas', async (_, usuario) => {
    const { fuente, cliente } = falso(usuario);
    await expect(fuente.reservas()).rejects.toBeInstanceOf(SesionPerdida);
    expect(cliente.from).not.toHaveBeenCalled();
  });

  it.each([
    ['la red falla', sin('AuthRetryableFetchError', 0)],
    ['hay demasiados pedidos', sin('AuthApiError', 429)],
  ])('si %s no la da por perdida', async (_, usuario) => {
    await expect(falso(usuario).fuente.reservas()).resolves.toEqual([]);
  });

  it('cerrar sesión o entrar con otra cuenta obliga a releer', async () => {
    const { fuente, sesion } = falso(yo);
    const alCambiar = vi.fn();
    fuente.suscribirReservas(alCambiar);
    sesion('SIGNED_IN', { access_token: 'a', user: { id: 'yo' } });
    await new Promise((r) => setTimeout(r, 5));
    expect(alCambiar).not.toHaveBeenCalled();
    sesion('SIGNED_OUT', null);
    sesion('SIGNED_IN', { access_token: 'b', user: { id: 'otra' } });
    await new Promise((r) => setTimeout(r, 5));
    expect(alCambiar).toHaveBeenCalledTimes(2);
  });

  it('marca lo que ya no se puede reservar y cuándo cierra la subasta', async () => {
    const live = { id: 'l1', vendedor_id: 'v', titulo: 't', estado: 'en_vivo', mensajes_ocultos: [] };
    const item = (id: string, estado = 'disponible') => ({ id, live_id: 'l1', producto_id: `p-${id}`, precio: 1, moneda: 'BOB', estado });
    const producto = (id: string, estado: string) => ({ id: `p-${id}`, titulo: id, fotos: [], condicion: 'nuevo', estado });
    const { fuente } = falso(yo, {
      lives: [live],
      live_productos: [item('cerrada'), item('abierta'), item('pagando', 'reservado')],
      productos: [producto('cerrada', 'reservado'), producto('abierta', 'en_subasta'), producto('pagando', 'reservado')],
      subastas: [
        { producto_id: 'p-cerrada', precio_actual: 5, total_pujas: 1, estado: 'finalizada', finaliza_en: '2026-01-01T00:00:00Z' },
        { producto_id: 'p-abierta', precio_actual: 5, total_pujas: 1, estado: 'activa', finaliza_en: '2026-02-01T00:00:00Z' },
      ],
    });
    const [primero] = await fuente.listar();
    expect(primero!.productos.map((p) => [p.id, p.noDisponible, p.subastaCierraEn])).toEqual([
      ['cerrada', true, null],
      ['abierta', false, '2026-02-01T00:00:00Z'],
      ['pagando', false, null],
    ]);
  });
});
