import { beforeEach, expect, it, vi } from 'vitest';
import { crearProductoLive } from './actions';

const { rpc, getUser } = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc, auth: { getUser } }) }));

const moderador = '11111111-1111-4111-8111-111111111111';
const vendedor = '22222222-2222-4222-8222-222222222222';
const solicitud = '33333333-3333-4333-8333-333333333333';
const datos = { liveId: vendedor, solicitudId: solicitud, titulo: 'Sillón azul', precio: 100,
  descripcion: 'Tapizado en tela azul.', condicion: 'buen_estado', fotoRuta: `${moderador}/${solicitud}.jpg` };

beforeEach(() => {
  getUser.mockReset().mockResolvedValue({ data: { user: { id: moderador } }, error: null });
  rpc.mockReset().mockResolvedValue({ data: { ok: true, producto_id: solicitud, live_producto_id: 'item' }, error: null });
});

it('crea en el live del vendedor con la foto del moderador y sin pedir mostrar', async () => {
  expect(await crearProductoLive(datos)).toEqual({ ok: true, productoId: solicitud, liveProductoId: 'item' });
  expect(rpc).toHaveBeenCalledWith('crear_producto_live', {
    p_live_id: vendedor, p_producto_id: solicitud, p_titulo: datos.titulo, p_precio: datos.precio,
    p_condicion: datos.condicion, p_descripcion: datos.descripcion, p_foto_path: datos.fotoRuta,
  });
});

it('no manda al RPC una ruta ajena aunque sea la carpeta del vendedor', async () => {
  const fotoRuta = `${vendedor}/${solicitud}.jpg`;
  expect(await crearProductoLive({ ...datos, fotoRuta })).toEqual({ ok: false, codigo: 'FOTO_INVALIDA', error: 'Volvé a subir la foto.' });
  expect(rpc).not.toHaveBeenCalled();
});
