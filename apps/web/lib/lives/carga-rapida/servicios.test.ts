import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearServicios } from './servicios';

const mocks = vi.hoisted(() => ({ cliente: vi.fn(), crear: vi.fn(), upload: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: mocks.cliente }));
vi.mock('./actions', () => ({ crearProductoLive: mocks.crear }));

const foto = { type: 'image/jpeg', size: 10 } as Blob;

beforeEach(() => {
  mocks.upload.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.from.mockReset().mockReturnValue({ upload: mocks.upload });
  mocks.cliente.mockReset().mockReturnValue({ storage: { from: mocks.from } });
  mocks.crear.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('con Supabase', () => {
  it('sube al bucket sin pisar y crea con la server action', async () => {
    const servicios = crearServicios()!;
    expect(await servicios.subir('u/a.jpg', foto)).toEqual({ ok: true });
    expect(mocks.from).toHaveBeenCalledWith('fotos-productos');
    expect(mocks.upload).toHaveBeenCalledWith('u/a.jpg', foto, { upsert: false, contentType: 'image/jpeg' });
    expect(servicios.crear).toBe(mocks.crear);
  });

  it.each([
    { statusCode: '409', message: 'The resource already exists' },
    { status: 409, message: 'x' },
    { statusCode: '400', error: 'Duplicate', message: 'x' },
  ])('si la ruta ya existe (se perdió la respuesta) la da por subida: %o', async (error) => {
    mocks.upload.mockResolvedValue({ data: null, error });
    expect(await crearServicios()!.subir('u/a.jpg', foto)).toEqual({ ok: true });
  });

  it('avisa el tope diario y el resto como reintentable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.upload.mockResolvedValueOnce({ data: null, error: { message: 'Llegaste al límite de 60 fotos en 24 horas.' } });
    expect(await crearServicios()!.subir('u/a.jpg', foto)).toEqual({ ok: false, error: 'Llegaste al límite de 60 fotos en 24 horas.' });
    mocks.upload.mockResolvedValueOnce({ data: null, error: { message: 'secreto' } });
    expect(await crearServicios()!.subir('u/a.jpg', foto)).toEqual({ ok: false, error: 'No pudimos subir la foto. Intentá de nuevo.' });
  });
});

describe('sin Supabase', () => {
  beforeEach(() => mocks.cliente.mockReturnValue(null));

  it('en desarrollo simula sin llamar al servidor y repetir no duplica', async () => {
    const servicios = crearServicios()!;
    expect(await servicios.subir('u/a.jpg', foto)).toEqual({ ok: true });
    const entrada = { liveId: 'live-1', solicitudId: 's1', titulo: 'Florero', precio: 80, condicion: 'buen_estado', fotoRuta: 'u/a.jpg' } as const;
    const primera = await servicios.crear(entrada);
    expect(primera).toEqual({ ok: true, productoId: 's1', liveProductoId: 'muestra-s1' });
    expect(await servicios.crear(entrada)).toEqual(primera);
    expect(mocks.crear).not.toHaveBeenCalled();
  });

  it('en producción no hay muestra', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(crearServicios()).toBeNull();
  });
});
