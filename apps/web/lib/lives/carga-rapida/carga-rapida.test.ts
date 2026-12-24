// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearProductoLive } from './actions';
import { MAX_BYTES_FOTO, rutaDeFoto } from './foto';
import { limpiarFotosHuerfanas } from './limpieza';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn(), server: vi.fn(), getUser: vi.fn(), rpc: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: mocks.server }));

const USUARIO = '22222222-2222-4222-8222-222222222222';
const LIVE = '11111111-1111-4111-8111-111111111111';
const SOLICITUD = '33333333-3333-4333-8333-333333333333';
const FOTO = `${USUARIO}/44444444-4444-4444-8444-444444444444.jpg`;
const ENTRADA = {
  liveId: LIVE,
  solicitudId: SOLICITUD,
  titulo: '  Florero de cerámica ',
  precio: 80,
  condicion: 'buen_estado',
  fotoRuta: FOTO,
};
const GENERICO = { ok: false, codigo: 'ERROR', error: 'No pudimos guardar el producto. Intentá de nuevo.' };

beforeEach(() => {
  mocks.getUser.mockReset().mockResolvedValue({ data: { user: { id: USUARIO } }, error: null });
  mocks.rpc.mockReset().mockResolvedValue({ data: { ok: true, producto_id: SOLICITUD, live_producto_id: 'lp-1' }, error: null });
  mocks.server.mockReset().mockResolvedValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc });
  mocks.remove.mockReset().mockImplementation(async (rutas: string[]) => ({ data: rutas.map((name) => ({ name })), error: null }));
  mocks.admin.mockReset().mockReturnValue({ rpc: mocks.rpc, storage: { from: () => ({ remove: mocks.remove }) } });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('rutaDeFoto', () => {
  it('arma <usuario>/<uuid>.<ext> según el tipo', () => {
    expect(rutaDeFoto(USUARIO, { type: 'image/jpeg', size: 10 })).toMatch(new RegExp(`^${USUARIO}/[0-9a-f-]{36}\\.jpg$`));
    expect(rutaDeFoto(USUARIO, { type: 'image/png', size: 10 })).toMatch(/\.png$/);
    expect(rutaDeFoto(USUARIO, { type: 'image/webp', size: MAX_BYTES_FOTO })).toMatch(/\.webp$/);
  });

  it('rechaza otros tipos, archivos vacíos o de más de 5 MB', () => {
    for (const type of ['image/svg+xml', 'text/html', 'image/heic', '', 'toString']) {
      expect(rutaDeFoto(USUARIO, { type, size: 10 })).toBeNull();
    }
    expect(rutaDeFoto(USUARIO, { type: 'image/jpeg', size: 0 })).toBeNull();
    expect(rutaDeFoto(USUARIO, { type: 'image/jpeg', size: MAX_BYTES_FOTO + 1 })).toBeNull();
  });
});

describe('crearProductoLive', () => {
  it('llama a la RPC con los datos normalizados y devuelve los ids', async () => {
    expect(await crearProductoLive(ENTRADA)).toEqual({ ok: true, productoId: SOLICITUD, liveProductoId: 'lp-1' });
    expect(mocks.rpc).toHaveBeenCalledWith('crear_producto_live', {
      p_live_id: LIVE,
      p_producto_id: SOLICITUD,
      p_titulo: 'Florero de cerámica',
      p_precio: 80,
      p_condicion: 'buen_estado',
      p_foto_path: FOTO,
    });
  });

  it.each([
    [{ titulo: 'Taza' }, 'El título tiene que tener entre 5 y 120 caracteres.'],
    [{ precio: 0.5 }, 'Ingresá un precio válido, de al menos 1.'],
    [{ precio: Number.NaN }, 'Ingresá un precio válido, de al menos 1.'],
    [{ precio: '80' }, 'Ingresá un precio válido, de al menos 1.'],
    [{ condicion: undefined }, 'Elegí la condición del producto.'],
    [{ fotoRuta: 'https://evil.example/x.jpg' }, 'Volvé a subir la foto.'],
    [{ fotoRuta: `${USUARIO}/../x.jpg` }, 'Volvé a subir la foto.'],
    [{ liveId: 'no' }, 'Revisá los datos del producto.'],
    [{ solicitudId: undefined }, 'Revisá los datos del producto.'],
  ])('rechaza %o sin llamar a la base', async (cambio, error) => {
    expect(await crearProductoLive({ ...ENTRADA, ...cambio })).toEqual({ ok: false, codigo: 'DATOS_INVALIDOS', error });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rechaza una entrada que no es un objeto', async () => {
    expect(await crearProductoLive(null)).toMatchObject({ ok: false, codigo: 'DATOS_INVALIDOS' });
  });

  it('sin sesión no llama a la RPC', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await crearProductoLive(ENTRADA)).toEqual({ ok: false, codigo: 'SIN_SESION', error: 'Necesitás iniciar sesión.' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('devuelve el código y el mensaje de la RPC', async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, codigo: 'ESTADO_LIVE', error: 'Este live ya finalizó.' }, error: null });
    expect(await crearProductoLive(ENTRADA)).toEqual({ ok: false, codigo: 'ESTADO_LIVE', error: 'Este live ya finalizó.' });
  });

  it('un error de la base no sale en el resultado ni en el log', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'Key (id)=(secreto) exists' } });
    expect(await crearProductoLive(ENTRADA)).toEqual(GENERICO);
    expect(console.error).toHaveBeenCalledWith('[lives] crear_producto_live:', 'Error 23505');
  });

  it('sin Supabase o con una excepción responde el error genérico', async () => {
    mocks.server.mockResolvedValueOnce(null);
    expect(await crearProductoLive(ENTRADA)).toEqual(GENERICO);
    mocks.rpc.mockRejectedValueOnce(new Error('secreto'));
    expect(await crearProductoLive(ENTRADA)).toEqual(GENERICO);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secreto');
  });
});

describe('limpiarFotosHuerfanas', () => {
  it('borra por la API de Storage lo que la base marca como huérfano', async () => {
    mocks.rpc.mockResolvedValue({ data: ['u/a.jpg', 'u/b.png'], error: null });
    expect(await limpiarFotosHuerfanas()).toEqual({ ok: true, borradas: 2 });
    expect(mocks.rpc).toHaveBeenCalledWith('fotos_producto_huerfanas', { p_limite: 100 });
    expect(mocks.remove).toHaveBeenCalledWith(['u/a.jpg', 'u/b.png']);
  });

  it('sin huérfanas no llama a Storage', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect(await limpiarFotosHuerfanas()).toEqual({ ok: true, borradas: 0 });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('sin service role o con error devuelve ok: false', async () => {
    mocks.admin.mockReturnValueOnce(null);
    expect(await limpiarFotosHuerfanas()).toEqual({ ok: false });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'x' } });
    expect(await limpiarFotosHuerfanas()).toEqual({ ok: false });
    mocks.rpc.mockResolvedValueOnce({ data: ['u/a.jpg'], error: null });
    mocks.remove.mockResolvedValueOnce({ data: null, error: new Error('x') });
    expect(await limpiarFotosHuerfanas()).toEqual({ ok: false });
  });
});

describe('condiciones', () => {
  it.each(['nuevo_con_etiqueta', 'nuevo_sin_etiqueta', 'como_nuevo', 'buen_estado', 'aceptable', 'para_reparar'])(
    'acepta %s, del enum de la base',
    async (condicion) => {
      expect(await crearProductoLive({ ...ENTRADA, condicion })).toMatchObject({ ok: true });
    },
  );
});
