// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as route from './route';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));

const SECRETO = 'secreto-de-prueba-de-32-caracteres!!';
const URL_AVISOS = 'http://web.test/api/avisos/telefono';
const SID = 'AC-sid-de-prueba';
const TOKEN_TWILIO = 'token-de-prueba';
const SUBASTA = '22222222-2222-4222-8222-222222222222';
const TELEFONO = '59171234567';

const fila = (n: number, telefono = TELEFONO) => ({
  id: `id-${n}`, token: `token-${n}`, tipo: 'te_llego', telefono,
  datos: { rol: 'comprador', titulo: 'Cafetera', orden_id: 'orden', subasta_id: SUBASTA },
});

let filas: ReturnType<typeof fila>[];
let cierres: Record<string, string>;
let fallos: Set<string>;
let registros: unknown[][];
const rpc = vi.fn();
const enviar = vi.fn<(url: string, opciones: RequestInit) => Promise<Response>>();

const responder = (status: number, cuerpo: unknown = {}) => new Response(JSON.stringify(cuerpo), { status });
const pedir = (authorization: string | undefined = `Bearer ${SECRETO}`) =>
  route.POST(new Request(URL_AVISOS, { method: 'POST', headers: authorization ? { authorization } : {} }));
const resumen = (tomados = 0, enviados = 0, reintentos = 0, rechazados = 0, fallas: string[] = []) => ({
  tomados, enviados, reintentos, rechazados, fallas,
});
const destino = (opciones: RequestInit) => new URLSearchParams(String(opciones.body)).get('To');

beforeEach(() => {
  filas = [fila(1), fila(2)];
  cierres = {};
  fallos = new Set();
  registros = [];
  rpc.mockReset().mockImplementation(async (fn: string, args: Record<string, unknown>) => {
    if (fallos.has(fn)) return { data: null, error: { message: `falló con ${TELEFONO}` } };
    if (fn === 'tomar_avisos_telefono') return { data: filas.slice(0, Number(args.p_limite)), error: null };
    const { p_id, p_token, p_resultado, p_codigo } = args;
    expect(p_token).toBe(String(p_id).replace('id', 'token'));
    cierres[String(p_id)] = p_codigo ? `${p_resultado}:${p_codigo}` : String(p_resultado);
    return { data: true, error: null };
  });
  enviar.mockReset().mockImplementation(async () => responder(201, { sid: 'SM1' }));
  mocks.admin.mockReset().mockReturnValue({ rpc });
  vi.stubGlobal('fetch', enviar);
  vi.stubEnv('AVISOS_TELEFONO_SECRET', SECRETO);
  vi.stubEnv('TWILIO_ACCOUNT_SID', SID);
  vi.stubEnv('TWILIO_AUTH_TOKEN', TOKEN_TWILIO);
  vi.stubEnv('TWILIO_PHONE_NUMBER', '+15005550006');
  for (const metodo of ['error', 'warn', 'info', 'log'] as const) {
    vi.spyOn(console, metodo).mockImplementation((...args: unknown[]) => void registros.push(args));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /api/avisos/telefono', () => {
  it('corre en Node, nunca se cachea y tiene tope de duración', () => {
    expect(route.runtime).toBe('nodejs');
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.maxDuration).toBe(60);
  });

  it.each([
    ['sin Bearer', SECRETO],
    ['secreto distinto', `Bearer ${SECRETO.slice(0, -1)}?`],
    ['secreto con agregado', `Bearer ${SECRETO}x`],
    ['sin cabecera', ''],
  ])('%s: 401 y no toca nada', async (_nombre, cabecera) => {
    const respuesta = await pedir(cabecera);
    expect(respuesta.status).toBe(401);
    expect(await respuesta.text()).toBe('');
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });

  it.each([undefined, '', 'corto'])('con la variable %o siempre rechaza', async (valor) => {
    vi.stubEnv('AVISOS_TELEFONO_SECRET', valor);
    expect((await pedir(`Bearer ${valor ?? ''}`)).status).toBe(401);
    expect((await pedir()).status).toBe(401);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it.each(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'])(
    'sin %s responde bien sin tomar ningún aviso', async (variable) => {
      vi.stubEnv(variable, '');
      const respuesta = await pedir();
      expect(respuesta.status).toBe(200);
      expect(await respuesta.json()).toEqual(resumen());
      expect(rpc).not.toHaveBeenCalled();
      expect(enviar).not.toHaveBeenCalled();
    });

  it('manda por la API de Twilio y los marca enviados', async () => {
    const respuesta = await pedir();
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
    expect(await respuesta.json()).toEqual(resumen(2, 2));
    expect(cierres).toEqual({ 'id-1': 'enviado', 'id-2': 'enviado' });
    expect(rpc).toHaveBeenCalledWith('tomar_avisos_telefono', { p_limite: 20 });

    const [url, opciones] = enviar.mock.calls[0];
    expect(url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`);
    expect(opciones.method).toBe('POST');
    expect(new Headers(opciones.headers).get('authorization'))
      .toBe(`Basic ${Buffer.from(`${SID}:${TOKEN_TWILIO}`).toString('base64')}`);
    expect(opciones.signal).toBeInstanceOf(AbortSignal);
    expect(Object.fromEntries(new URLSearchParams(String(opciones.body)))).toEqual({
      To: `+${TELEFONO}`, From: '+15005550006',
      Body: `Remata: ¿te llego Cafetera? Respondenos aca: https://remata.bo/ordenes/${SUBASTA}`,
    });
  });

  it.each(['5491155556666', '5912123456', '5917123456', '591712345678', '', '+1 500'])(
    'el número %o se rechaza sin llamar a Twilio', async (telefono) => {
      filas = [fila(1, telefono)];
      expect(await (await pedir()).json()).toEqual(resumen(1, 0, 0, 1));
      expect(cierres).toEqual({ 'id-1': 'rechazado:numero_no_boliviano' });
      expect(enviar).not.toHaveBeenCalled();
    });

  it('acepta un número de 6 y con "+"', async () => {
    filas = [fila(1, '+59161234567')];
    await pedir();
    expect(destino(enviar.mock.calls[0][1])).toBe('+59161234567');
  });

  it.each([
    [429, { code: 20429 }, 'reintentar:20429', resumen(1, 0, 1)],
    [500, {}, 'reintentar:500', resumen(1, 0, 1)],
    [503, 'no es json', 'reintentar:503', resumen(1, 0, 1)],
    [400, { code: 21211, message: `The 'To' number ${TELEFONO}` }, 'rechazado:21211', resumen(1, 0, 0, 1)],
    [404, { code: 'x' }, 'rechazado:404', resumen(1, 0, 0, 1)],
  ])('Twilio responde %i: %o', async (status, cuerpo, cierre, esperado) => {
    filas = [fila(1)];
    enviar.mockImplementation(async () => responder(status, cuerpo));
    const respuesta = await pedir();
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual(esperado);
    expect(cierres).toEqual({ 'id-1': cierre });
  });

  it('una falla de red reintenta y no frena a los otros', async () => {
    enviar.mockRejectedValueOnce(new Error(`ECONNRESET ${TELEFONO}`));
    expect(await (await pedir()).json()).toEqual(resumen(2, 1, 1));
    expect(cierres).toEqual({ 'id-1': 'reintentar:red', 'id-2': 'enviado' });
  });

  it.each([401, 403])('con %i corta el lote sin gastar intentos', async (status) => {
    filas = Array.from({ length: 12 }, (_, i) => fila(i + 1));
    enviar.mockImplementation(async () => responder(status, { code: 20003 }));
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(resumen(12, 0, 12, 0, ['credenciales']));
    expect(enviar).toHaveBeenCalledTimes(5);
    expect(new Set(Object.values(cierres))).toEqual(new Set(['reintentar:sin_intento']));
    expect(Object.keys(cierres)).toHaveLength(12);
  });

  it('pasado el plazo no empieza otra tanda y devuelve el resto sin gastar intentos', async () => {
    filas = Array.from({ length: 12 }, (_, i) => fila(i + 1));
    let ahora = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => ahora);
    enviar.mockImplementation(async () => {
      ahora = 6_000;
      return responder(201);
    });
    expect(await (await pedir()).json()).toEqual(resumen(12, 5, 7));
    expect(enviar).toHaveBeenCalledTimes(5);
    expect(cierres['id-6']).toBe('reintentar:sin_intento');
  });

  it('si falla tomar responde 503 sin mandar', async () => {
    fallos.add('tomar_avisos_telefono');
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(resumen(0, 0, 0, 0, ['tomar']));
    expect(enviar).not.toHaveBeenCalled();
  });

  it('si falla cerrar sigue con los demás y responde 503', async () => {
    fallos.add('cerrar_aviso_telefono');
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(resumen(2, 2, 0, 0, ['cerrar']));
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  it('sin cliente de servicio responde 503', async () => {
    mocks.admin.mockReturnValue(null);
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(resumen(0, 0, 0, 0, ['tomar']));
  });

  it('ni la respuesta ni los registros llevan teléfono, texto ni credenciales', async () => {
    enviar.mockRejectedValueOnce(new Error(`${TELEFONO} ${TOKEN_TWILIO}`))
      .mockImplementationOnce(async () => responder(401, { message: `${SID} ${TELEFONO}` }));
    fallos.add('cerrar_aviso_telefono');
    const cuerpo = await (await pedir()).text();
    expect(registros.length).toBeGreaterThan(0);
    const todo = cuerpo + JSON.stringify(registros) + registros.flat().map(String).join(' ');
    for (const secreto of [TELEFONO, TOKEN_TWILIO, SID, 'Cafetera']) expect(todo).not.toContain(secreto);
  });
});
