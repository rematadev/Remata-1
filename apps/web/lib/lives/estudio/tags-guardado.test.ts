import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITE_MS } from '../feed/con-limite';
import { crearGuardadoTags, type EstadoTags } from './tags-guardado';
import type { ResultadoTags } from './types';

const conflicto = (version: number): ResultadoTags => ({ ok: false, codigo: 'TAGS_DESACTUALIZADOS', error: 'Tus tags cambiaron.', version });

/** Base de mentira con la regla de versiones; cada pedido llega cuando la prueba lo decide. */
function servidor() {
  let version = 0;
  let tags: string[] = [];
  const pedidos: {
    tags: string[];
    version: number | undefined;
    llegar(): Promise<void>;
    responder(salida: ResultadoTags): Promise<void>;
  }[] = [];
  const fuente = {
    tags: async () => [...tags],
    guardarTags: (_liveId: string, lista: string[], vista?: number) =>
      new Promise<ResultadoTags>((resolver) => {
        const responder = async (salida: ResultadoTags) => {
          resolver(salida);
          await vi.advanceTimersByTimeAsync(0);
        };
        pedidos.push({
          tags: lista,
          version: vista,
          responder,
          llegar() {
            if (vista !== undefined && vista !== version) return responder(conflicto(version));
            version += 1;
            tags = lista;
            return responder({ ok: true, tags: lista, version });
          },
        });
      }),
  };
  return { fuente, pedidos, guardados: () => tags };
}

async function equipo(base: ReturnType<typeof servidor>) {
  let estado!: EstadoTags;
  const control = crearGuardadoTags(base.fuente, (e) => { estado = e; });
  control.vincular('live');
  await vi.advanceTimersByTimeAsync(0);
  return { control, ver: () => estado };
}
const cortar = () => vi.advanceTimersByTimeAsync(LIMITE_MS);
const REINTENTO = 'Reintentar guardar los tags';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('un guardado viejo que llega tarde', () => {
  async function dosPedidos() {
    const base = servidor();
    const a = await equipo(base);
    a.control.agregar('uno');
    await cortar();
    a.control.agregar('dos');
    return { base, ...a };
  }

  it('si llega antes que el nuevo, el nuevo se reenvía con la versión al día', async () => {
    const { base, ver } = await dosPedidos();
    await base.pedidos[0].llegar();
    await base.pedidos[1].llegar();
    expect(base.pedidos[2]).toMatchObject({ tags: ['uno', 'dos'], version: 1 });
    await base.pedidos[2].llegar();
    expect(base.guardados()).toEqual(['uno', 'dos']);
    expect(ver()).toMatchObject({ tags: ['uno', 'dos'], error: '', reintento: null });
  });

  it('si llega después que el nuevo, se rechaza', async () => {
    const { base, ver } = await dosPedidos();
    await base.pedidos[1].llegar();
    await base.pedidos[0].llegar();
    expect(base.guardados()).toEqual(['uno', 'dos']);
    expect(base.pedidos).toHaveLength(2);
    expect(ver()).toMatchObject({ tags: ['uno', 'dos'], error: '', reintento: null });
  });

  it('la respuesta de un pedido abandonado se ignora entera', async () => {
    const { base, ver } = await dosPedidos();
    await base.pedidos[0].responder({ ok: true, tags: ['viejo'], version: 99 });
    expect(ver().tags).toEqual(['uno', 'dos']);
    await base.pedidos[1].llegar();
    ver();
    expect(base.pedidos).toHaveLength(2);
    expect(base.pedidos[1].version).toBe(0);
    expect(ver().tags).toEqual(['uno', 'dos']);
  });
});

describe('dos equipos', () => {
  it('queda el último que guardó', async () => {
    const base = servidor();
    const a = await equipo(base);
    const b = await equipo(base);
    a.control.agregar('uno');
    await base.pedidos[0].llegar();
    b.control.agregar('dos');
    await base.pedidos[1].llegar();
    await base.pedidos[2].llegar();
    expect(base.guardados()).toEqual(['dos']);
    a.control.agregar('tres');
    await base.pedidos[3].llegar();
    await base.pedidos[4].llegar();
    expect(base.guardados()).toEqual(['uno', 'tres']);
  });
});

describe('cuando no se sabe si llegó', () => {
  it('conserva la lista elegida y reintenta', async () => {
    const base = servidor();
    const { control, ver } = await equipo(base);
    control.agregar('uno');
    await cortar();
    expect(ver()).toMatchObject({ tags: ['uno'], reintento: REINTENTO });
    expect(ver().error).not.toBe('');
    control.reintentar();
    await base.pedidos[1].llegar();
    expect(base.guardados()).toEqual(['uno']);
    expect(ver()).toMatchObject({ error: '', reintento: null });
  });

  it.each([
    ['una excepción', async () => { throw new Error('red'); }],
    ['una respuesta sin código', async (): Promise<ResultadoTags> => ({ ok: false, codigo: null, error: 'Sin conexión.' })],
  ])('tras %s conserva la lista', async (_nombre, falla) => {
    const base = servidor();
    const { control, ver } = await equipo(base);
    vi.spyOn(base.fuente, 'guardarTags').mockImplementationOnce(falla);
    control.agregar('uno');
    await vi.advanceTimersByTimeAsync(0);
    expect(ver()).toMatchObject({ tags: ['uno'], reintento: REINTENTO });
  });

  it.each([[[0, 1]], [[1, 0]]])('sacar el primer tag se guarda, llegando en el orden %s', async (orden) => {
    const base = servidor();
    const { control, ver } = await equipo(base);
    control.agregar('uno');
    await cortar();
    control.quitar('uno');
    expect(base.pedidos[1]).toMatchObject({ tags: [], version: 0 });
    for (const i of orden) await base.pedidos[i].llegar();
    if (base.pedidos[2]) await base.pedidos[2].llegar();
    expect(base.guardados()).toEqual([]);
    expect(ver()).toMatchObject({ tags: [], error: '', reintento: null });
  });

  it('un rechazo posterior deja la lista confirmada y ofrece guardarla', async () => {
    const base = servidor();
    const { control, ver } = await equipo(base);
    control.agregar('uno');
    await cortar();
    control.agregar('dos');
    await base.pedidos[1].responder({ ok: false, codigo: 'TAG_BLOQUEADO', error: 'Ese tag no se puede usar.' });
    expect(ver()).toMatchObject({ tags: [], error: 'Ese tag no se puede usar.', reintento: REINTENTO });
  });

  it('sacar todo durante un envío que choca también se guarda', async () => {
    const base = servidor();
    const otro = await equipo(base);
    const { control } = await equipo(base);
    otro.control.agregar('ajeno');
    await base.pedidos[0].llegar();
    control.agregar('uno');
    control.quitar('uno');
    await base.pedidos[1].llegar();
    expect(base.pedidos[2]).toMatchObject({ tags: [], version: 1 });
    await base.pedidos[2].llegar();
    expect(base.guardados()).toEqual([]);
  });
});

it('tras 5 choques seguidos deja de insistir y ofrece reintentar', async () => {
  const base = servidor();
  const { control, ver } = await equipo(base);
  const guardar = vi.spyOn(base.fuente, 'guardarTags').mockImplementation(async () => conflicto(7));
  control.agregar('uno');
  await vi.advanceTimersByTimeAsync(0);
  expect(guardar).toHaveBeenCalledTimes(5);
  expect(ver()).toMatchObject({ tags: ['uno'], reintento: REINTENTO });
});

it('tras recargar, un tag rechazado no ofrece guardar la lista que ya estaba', async () => {
  const base = servidor();
  const otro = await equipo(base);
  otro.control.agregar('casa');
  await base.pedidos[0].llegar();
  const { control, ver } = await equipo(base);
  control.agregar('feo');
  await base.pedidos[1].llegar();
  await base.pedidos[2].responder({ ok: false, codigo: 'TAG_BLOQUEADO', error: 'Ese tag no se puede usar.' });
  expect(ver()).toMatchObject({ tags: ['casa'], error: 'Ese tag no se puede usar.', reintento: null });
});

it('cada live empieza en la versión 0', async () => {
  const base = servidor();
  const { control } = await equipo(base);
  control.agregar('uno');
  await base.pedidos[0].llegar();
  control.vincular('otro');
  await vi.advanceTimersByTimeAsync(0);
  control.agregar('dos');
  expect(base.pedidos[1].version).toBe(0);
});
