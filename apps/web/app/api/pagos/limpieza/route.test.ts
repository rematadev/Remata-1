// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as route from './route';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn(), correos: vi.fn() }));
vi.mock('@/lib/correo/enviar', () => ({ avisarApelaciones: mocks.correos }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));

const SECRETO = 'secreto-de-prueba-de-32-caracteres!!';
const UID = '11111111-1111-4111-8111-111111111111';
const URL_LIMPIEZA = 'http://web.test/api/pagos/limpieza';
const FALLA = { message: `no se pudo con ${UID}/carnet.jpg` };

const rutas = (prefijo: string, cuantas: number) =>
  Array.from({ length: cuantas }, (_, i) => `${UID}/${prefijo}-${i}.jpg`);

let objetos: Record<string, Set<string>>;
let sinConfirmar: Set<string>;
let verifSinConfirmar: Set<string>;
let fallos: Set<string>;
let pasos: string[];
let registros: unknown[][];

// Base y Storage en memoria. Lista las fotos de QR sin confirmar aunque el archivo ya no esté:
// es lo que hace falta para completar una corrida cortada.
const cliente = {
  async rpc(fn: string, args: { p_limite?: number; p_paths?: string[] }) {
    // Las retiradas corren en paralelo y tienen su propia prueba: acá no hay ninguna.
    if (fn === 'tomar_fotos_retiradas' || fn === 'fotos_retiradas_vencidas') return { data: [], error: null };
    pasos.push(fn);
    if (fallos.has(fn)) return { data: null, error: FALLA };
    if (fn === 'fotos_qr_para_borrar') {
      return { data: [...new Set([...objetos['revision-qr'], ...sinConfirmar])].slice(0, args.p_limite), error: null };
    }
    if (fn === 'verificaciones_para_borrar') {
      return { data: [...new Set([...objetos.verificaciones, ...verifSinConfirmar])].slice(0, args.p_limite), error: null };
    }
    if (fn === 'confirmar_verificaciones_borradas') {
      const hechas = (args.p_paths ?? []).filter((p) => !objetos.verificaciones.has(p) && verifSinConfirmar.delete(p));
      return { data: { ok: true, borradas: hechas.length }, error: null };
    }
    if (fn === 'evidencia_huerfana') {
      return { data: [...objetos['evidencia-ordenes']].slice(0, args.p_limite), error: null };
    }
    if (fn === 'apelaciones_huerfanas') {
      return { data: [...objetos.apelaciones].slice(0, args.p_limite), error: null };
    }
    const borradas = (args.p_paths ?? []).filter((p) => !objetos['revision-qr'].has(p) && sinConfirmar.delete(p));
    return { data: { ok: true, borradas: borradas.length }, error: null };
  },
  storage: {
    from: (bucket: string) => ({
      async remove(paths: string[]) {
        pasos.push(`remove ${bucket}`);
        if (fallos.has(`remove ${bucket}`)) return { data: null, error: FALLA };
        return { data: paths.filter((p) => objetos[bucket].delete(p)).map((name) => ({ name })), error: null };
      },
    }),
  },
};

const cargar = (carnets: number, evidencias: number, verificaciones = 0, apelaciones = 0) => {
  objetos = {
    'revision-qr': new Set(rutas('carnet', carnets)),
    verificaciones: new Set(rutas('identidad', verificaciones)),
    'evidencia-ordenes': new Set(rutas('entrega', evidencias)),
    apelaciones: new Set(rutas('apelacion', apelaciones)),
  };
  sinConfirmar = new Set(objetos['revision-qr']);
  verifSinConfirmar = new Set(objetos.verificaciones);
};
const pedir = (authorization: string | undefined = `Bearer ${SECRETO}`) =>
  route.POST(new Request(URL_LIMPIEZA, { method: 'POST', headers: authorization ? { authorization } : {} }));
const sinAutorizacion = () => route.POST(new Request(URL_LIMPIEZA, { method: 'POST' }));
const resumen = (borradas = 0, confirmadas = 0, evidencia = 0, fallas: string[] = [], verif = 0, verifConfirmadas = verif, apelaciones = 0) => ({
  qr: { borradas, confirmadas }, verificaciones: { borradas: verif, confirmadas: verifConfirmadas },
  evidencia: { borradas: evidencia }, apelaciones: { borradas: apelaciones }, fallas,
  retiradas: { copiadas: 0, sinArchivo: 0, vencidas: 0, falla: false },
  correos: { enviados: 0, falla: false },
});

beforeEach(() => {
  cargar(2, 3);
  fallos = new Set();
  pasos = [];
  registros = [];
  mocks.admin.mockReset().mockReturnValue(cliente);
  mocks.correos.mockReset().mockResolvedValue({ enviados: 0, falla: false });
  vi.stubEnv('PAGOS_LIMPIEZA_SECRET', SECRETO);
  for (const metodo of ['error', 'warn', 'info', 'log'] as const) {
    vi.spyOn(console, metodo).mockImplementation((...args: unknown[]) => void registros.push(args));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('POST /api/pagos/limpieza', () => {
  it('corre en Node, nunca se cachea y tiene tope de duración', () => {
    expect(route.runtime).toBe('nodejs');
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.maxDuration).toBe(60);
  });

  it.each([
    ['sin Bearer', SECRETO],
    ['secreto distinto', `Bearer ${SECRETO.slice(0, -1)}?`],
    ['secreto con agregado', `Bearer ${SECRETO}x`],
  ])('%s: 401 y no toca nada', async (_nombre, cabecera) => {
    const respuesta = await pedir(cabecera);
    expect(respuesta.status).toBe(401);
    expect(await respuesta.text()).toBe('');
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('sin cabecera: 401 y no toca nada', async () => {
    expect((await sinAutorizacion()).status).toBe(401);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it.each([undefined, '', 'corto'])('con la variable %o siempre rechaza', async (valor) => {
    vi.stubEnv('PAGOS_LIMPIEZA_SECRET', valor);
    expect((await pedir(`Bearer ${valor ?? ''}`)).status).toBe(401);
    expect((await pedir()).status).toBe(401);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('sin nada para borrar no llama a Storage', async () => {
    cargar(0, 0);
    const respuesta = await pedir();
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
    expect(await respuesta.json()).toEqual(resumen());
    expect(pasos).toEqual(['fotos_qr_para_borrar', 'verificaciones_para_borrar', 'evidencia_huerfana', 'apelaciones_huerfanas']);
  });

  it('borra y confirma los carnets antes que las evidencias', async () => {
    expect(await (await pedir()).json()).toEqual(resumen(2, 2, 3));
    expect(pasos).toEqual([
      'fotos_qr_para_borrar', 'remove revision-qr', 'confirmar_fotos_qr_borradas',
      'verificaciones_para_borrar', 'evidencia_huerfana', 'remove evidencia-ordenes', 'apelaciones_huerfanas',
    ]);
    expect(sinConfirmar.size).toBe(0);
  });

  it('con tandas completas sigue hasta vaciar', async () => {
    cargar(100, 201);
    expect(await (await pedir()).json()).toEqual(resumen(100, 100, 201));
    expect(pasos.filter((p) => p === 'remove evidencia-ordenes')).toHaveLength(3);
    expect(objetos['evidencia-ordenes'].size).toBe(0);
  });

  it('pasado el plazo no empieza otra tanda, pero llega a las dos partes', async () => {
    cargar(250, 250);
    let ahora = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => (ahora += 60_000));
    expect(await (await pedir()).json()).toEqual(resumen(100, 100, 100));
  });

  it('si Storage no borra nada no queda dando vueltas', async () => {
    cargar(0, 100);
    vi.spyOn(objetos['evidencia-ordenes'], 'delete').mockReturnValue(false);
    expect(await (await pedir()).json()).toEqual(resumen());
    expect(pasos.filter((p) => p === 'remove evidencia-ordenes')).toHaveLength(1);
  });

  it.each([
    ['fotos_qr_para_borrar', resumen(0, 0, 3, ['qr'])],
    ['remove revision-qr', resumen(0, 0, 3, ['qr'])],
    ['confirmar_fotos_qr_borradas', resumen(2, 0, 3, ['qr'])],
    ['evidencia_huerfana', resumen(2, 2, 0, ['evidencia'])],
    ['remove evidencia-ordenes', resumen(2, 2, 0, ['evidencia'])],
  ])('si falla %s responde 503 y hace la otra parte', async (paso, esperado) => {
    fallos.add(paso);
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(esperado);
  });

  it('manda los correos con el enlace a esta web; si fallan, borra igual y responde 503', async () => {
    mocks.correos.mockRejectedValue(new Error('gmail'));
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ ...resumen(2, 2, 3), correos: { enviados: 0, falla: true } });
    expect(mocks.correos).toHaveBeenCalledWith('http://web.test');
  });

  it('si no borra no confirma', async () => {
    fallos.add('remove revision-qr');
    await pedir();
    expect(pasos).not.toContain('confirmar_fotos_qr_borradas');
  });

  it('una excepción en los carnets no frena las evidencias', async () => {
    vi.spyOn(cliente.storage, 'from').mockImplementationOnce(() => {
      throw new Error(FALLA.message);
    });
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(resumen(0, 0, 3, ['qr']));
  });

  it('cortada antes de confirmar, la siguiente corrida lo completa', async () => {
    fallos.add('confirmar_fotos_qr_borradas');
    await pedir();
    expect(sinConfirmar.size).toBe(2);
    fallos.clear();
    const respuesta = await pedir();
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual(resumen(0, 2));
    expect(sinConfirmar.size).toBe(0);
  });

  it('sin cliente de servicio responde 503', async () => {
    mocks.admin.mockReturnValue(null);
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({
      ...resumen(0, 0, 0, ['qr', 'verificaciones', 'evidencia', 'apelaciones']),
      retiradas: { copiadas: 0, sinArchivo: 0, vencidas: 0, falla: true },
    });
  });

  it('borra y confirma las fotos de verificación', async () => {
    cargar(0, 0, 3);
    expect(await (await pedir()).json()).toEqual(resumen(0, 0, 0, [], 3));
    expect(pasos).toEqual([
      'fotos_qr_para_borrar', 'verificaciones_para_borrar', 'remove verificaciones',
      'confirmar_verificaciones_borradas', 'evidencia_huerfana', 'apelaciones_huerfanas',
    ]);
    expect(verifSinConfirmar.size).toBe(0);
  });

  it.each([
    ['verificaciones_para_borrar', resumen(2, 2, 3, ['verificaciones'])],
    ['remove verificaciones', resumen(2, 2, 3, ['verificaciones'])],
    ['confirmar_verificaciones_borradas', resumen(2, 2, 3, ['verificaciones'], 3, 0)],
  ])('si falla %s responde 503 y hace los otros buckets', async (paso, esperado) => {
    cargar(2, 3, 3);
    fallos.add(paso);
    const respuesta = await pedir();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual(esperado);
  });

  it('completa la confirmación de verificaciones cortada', async () => {
    cargar(0, 0, 2);
    fallos.add('confirmar_verificaciones_borradas');
    await pedir();
    fallos.clear();
    expect(await (await pedir()).json()).toEqual(resumen(0, 0, 0, [], 0, 2));
  });

  it('borra las fotos de apelaciones sin usar, y si falla lo dice', async () => {
    cargar(0, 0, 0, 2);
    fallos.add('remove apelaciones');
    expect(await (await pedir()).json()).toEqual(resumen(0, 0, 0, ['apelaciones']));
    fallos.clear();
    expect(await (await pedir()).json()).toEqual(resumen(0, 0, 0, [], 0, 0, 2));
    expect(objetos.apelaciones.size).toBe(0);
  });

  it('ni la respuesta ni los registros llevan rutas o ids', async () => {
    fallos.add('confirmar_fotos_qr_borradas').add('remove evidencia-ordenes');
    const cuerpo = await (await pedir()).text();
    expect(registros).toHaveLength(2);
    const todo = cuerpo + registros.flat().map(String).join(' ') + JSON.stringify(registros);
    expect(todo).not.toContain(UID);
    expect(todo).not.toContain('.jpg');
  });
});
