import { describe, expect, it, vi } from 'vitest';
import { crearFuenteSupabase, type ClienteLives } from './fuente-supabase';

type Filas = Record<string, Record<string, unknown>[]>;
type Sesion = { access_token: string } | null;

function clienteFalso(filas: Filas, rpc: unknown = { ok: true }) {
  const oyentes: { tabla: string; filtro?: string; fn: (p: unknown) => void }[] = [];
  let alEstado: (estado: string) => void = () => {};
  let alSistema: (p: unknown) => void = () => {};
  let alSesion: (evento: string, sesion: Sesion) => void = () => {};
  const orden: string[] = [];
  const columnas: string[] = [];
  const desuscribirSesion = vi.fn();
  const canal = {
    on: vi.fn((tipo: string, f: { table: string; filter?: string }, fn: (p: unknown) => void) => {
      if (tipo === 'system') alSistema = fn;
      else oyentes.push({ tabla: f.table, filtro: f.filter, fn });
      return canal;
    }),
    subscribe: vi.fn((fn: (estado: string) => void) => {
      orden.push('subscribe');
      alEstado = fn;
      return canal;
    }),
  };
  function consulta(tabla: string) {
    let datos = [...(filas[tabla] ?? [])];
    const q = {
      select: (c: string) => (columnas.push(`${tabla}: ${c}`), q),
      eq: (c: string, v: unknown) => ((datos = datos.filter((f) => f[c] === v)), q),
      in: (c: string, v: unknown[]) => ((datos = datos.filter((f) => v.includes(f[c]))), q),
      order: () => q,
      limit: () => q,
      then: (fn: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: datos, error: null }).then(fn),
    };
    return q;
  }
  const cliente = {
    from: vi.fn(consulta),
    rpc: vi.fn(async () => ({ data: rpc, error: null })),
    channel: vi.fn(() => canal),
    removeChannel: vi.fn(),
    realtime: { setAuth: vi.fn<(token?: string) => Promise<void>>(async () => void orden.push('setAuth')) },
    auth: {
      onAuthStateChange: vi.fn((fn: (evento: string, sesion: Sesion) => void) => {
        alSesion = fn;
        return { data: { subscription: { unsubscribe: desuscribirSesion } } };
      }),
    },
  };
  return {
    cliente, oyentes, canal, orden, columnas, desuscribirSesion,
    estado: (e: string) => alEstado(e),
    sistema: (p: unknown) => alSistema(p),
    sesion: (e: string, token: string) => alSesion(e, { access_token: token }),
  };
}
const fuenteDe = (cliente: unknown, userId: string | null = 'yo') => crearFuenteSupabase(cliente as ClienteLives, userId);
const conectar = () => new Promise((r) => setTimeout(r, 0));
const eventos = () => ({ onLive: vi.fn(), onProducto: vi.fn(), onMensaje: vi.fn(), onSincronizar: vi.fn() });

const FILAS: Filas = {
  lives: [
    { id: 'l1', vendedor_id: 'v1', titulo: 'Uno', estado: 'en_vivo', playback_url: 'u1', producto_mostrado_id: 'lp1', mensajes_ocultos: ['m0'] },
    { id: 'l2', vendedor_id: 'v1', titulo: 'Dos', estado: 'finalizado', playback_url: 'u2', producto_mostrado_id: null, mensajes_ocultos: [] },
  ],
  live_productos: [{ id: 'lp1', live_id: 'l1', producto_id: 'p1', precio: '650.00', moneda: 'BOB', estado: 'disponible', vence_en: null, comprador_nombre: null, orden: 2, salio_en: '2026-12-27T10:00:00Z', quitado_en: null }],
  productos: [{ id: 'p1', titulo: 'Sillón', fotos: ['f.jpg'], condicion: 'buen_estado', descripcion: 'Tapizado azul, sin manchas.' }],
  perfiles_publicos: [{ id: 'v1', nombre_completo: 'Valeria Rojas', zona: 'Equipetrol' }],
  subastas: [{ producto_id: 'p1', precio_actual: 480, total_pujas: 3 }],
  live_mensajes: [
    { id: 'm2', live_id: 'l1', es_vendedor: true, autor_nombre: 'Valeria R.', texto: 'b', created_at: '2' },
    { id: 'm1', live_id: 'l1', es_vendedor: false, autor_nombre: 'Rodrigo G.', texto: 'a', created_at: '1' },
  ],
};

describe('fuente Supabase', () => {
  it('lista los lives al aire y agrega primero el pedido aunque haya terminado', async () => {
    const fuente = fuenteDe(clienteFalso(FILAS).cliente);
    expect((await fuente.listar()).map((l) => l.id)).toEqual(['l1']);
    const [primero, segundo] = await fuente.listar('l2');
    expect([primero!.id, segundo!.id]).toEqual(['l2', 'l1']);
    expect(segundo).toMatchObject({
      vendedorNombre: 'Valeria Rojas',
      zona: 'Equipetrol',
      productos: [{ id: 'lp1', titulo: 'Sillón', precio: 650, pujaMasAlta: 480, foto: 'f.jpg', orden: 2, salioEn: '2026-12-27T10:00:00Z', descripcion: 'Tapizado azul, sin manchas.' }],
    });
  });

  it('descarta los quitados aunque la fuente se los entregue al vendedor', async () => {
    const [visible] = FILAS.live_productos!;
    const quitado = { ...visible, id: 'quitado', quitado_en: '2026-12-27T10:00:00Z' };
    const { cliente, oyentes } = clienteFalso({ ...FILAS, live_productos: [visible!, quitado] });
    const fuente = fuenteDe(cliente, 'v1');
    expect((await fuente.obtener('l1'))?.productos.map((p) => p.id)).toEqual(['lp1']);
    const h = eventos();
    const salir = fuente.suscribirLive('l1', h);
    await conectar();
    oyentes.find((o) => o.tabla === 'live_productos')?.fn({ new: quitado });
    expect(h.onProducto).not.toHaveBeenCalled();
    salir();
  });

  it('al terminar no lista sin nombre el borrador que dejó de ser visible', async () => {
    const [visible] = FILAS.live_productos!;
    const oculto = { ...visible, id: 'oculto', producto_id: 'borrador-ajeno' };
    const { cliente } = clienteFalso({ ...FILAS, live_productos: [visible!, oculto] });
    expect((await fuenteDe(cliente).obtener('l1'))?.productos.map((p) => p.id)).toEqual(['lp1']);
  });

  it('si falla la lectura del live pedido lo informa, y si no existe muestra los demás', async () => {
    const { cliente } = clienteFalso(FILAS);
    expect((await fuenteDe(cliente).listar('no-existe')).map((l) => l.id)).toEqual(['l1']);
    const original = cliente.from.getMockImplementation()!;
    let lecturas = 0;
    cliente.from.mockImplementation((tabla: string) => {
      const q = original(tabla);
      if (tabla === 'lives' && ++lecturas === 2) {
        q.then = (fn) => Promise.resolve({ data: null, error: { message: 'red' } } as never).then(fn);
      }
      return q;
    });
    await expect(fuenteDe(cliente).listar('l2')).rejects.toThrow();
  });

  it('devuelve los mensajes del más viejo al más nuevo, sin pedir usuario_id', async () => {
    const { cliente, columnas } = clienteFalso(FILAS);
    const mensajes = await fuenteDe(cliente).mensajes('l1');
    expect(mensajes.map((m) => [m.id, m.esVendedor])).toEqual([['m1', false], ['m2', true]]);
    expect(columnas).toContain('live_mensajes: id, autor_nombre, autor_foto, texto, es_vendedor, es_moderador, created_at');
  });

  it('conserva la etiqueta de ayuda al cargar y recibir por Realtime, sin leer la identidad', async () => {
    const fila = { id: 'm3', live_id: 'l1', es_vendedor: false, es_moderador: true, autor_nombre: 'Diego M.', texto: 'Hola', created_at: '3' };
    const { cliente, oyentes } = clienteFalso({ ...FILAS, live_mensajes: [fila] });
    const f = fuenteDe(cliente);
    const esperado = { id: 'm3', esVendedor: false, esModerador: true, autorNombre: 'Diego M.', texto: 'Hola', creadoEn: '3' };
    expect(await f.mensajes('l1')).toEqual([esperado]);
    const h = eventos();
    const salir = f.suscribirLive('l1', h);
    await conectar();
    oyentes[2]!.fn({ new: fila });
    expect(h.onMensaje).toHaveBeenCalledWith(esperado);
    salir();
  });

  it('devuelve el id del mensaje enviado', async () => {
    const { cliente } = clienteFalso(FILAS, { ok: true, mensaje_id: 'm9' });
    expect(await fuenteDe(cliente).enviarMensaje('l1', 'Hola')).toMatchObject({ ok: true, mensajeId: 'm9' });
  });

  it('pregunta si la cuenta puede usar lives', async () => {
    const { cliente } = clienteFalso(FILAS, false);
    expect(await fuenteDe(cliente).habilitada()).toBe(false);
    expect(cliente.rpc).toHaveBeenCalledWith('mi_cuenta_remata_habilitada');
  });

  it('sin sesión no consulta reservas', async () => {
    const { cliente } = clienteFalso(FILAS);
    expect(await fuenteDe(cliente, null).reservas()).toEqual([]);
    expect(cliente.from).not.toHaveBeenCalled();
  });

  it('manda el precio visto y traduce la respuesta del RPC', async () => {
    const { cliente } = clienteFalso(FILAS, { ok: false, codigo: 'PRECIO_CAMBIO', error: 'El precio cambió.', precio: 700 });
    expect(await fuenteDe(cliente).reservar('lp1', 650)).toEqual({ ok: false, codigo: 'PRECIO_CAMBIO', error: 'El precio cambió.', precio: 700 });
    expect(cliente.rpc).toHaveBeenCalledWith('reservar_producto_live', { p_live_producto_id: 'lp1', p_precio_visto: 650 });
  });

  it('resincroniza cada vez que se conecta, aplica cambios y se desuscribe', async () => {
    const { cliente, oyentes, canal, estado } = clienteFalso(FILAS);
    const h = eventos();
    const salir = fuenteDe(cliente).suscribirLive('l1', h);
    await conectar();
    expect(oyentes.map((o) => [o.tabla, o.filtro])).toEqual([
      ['lives', 'id=eq.l1'],
      ['live_productos', 'live_id=eq.l1'],
      ['live_mensajes', 'live_id=eq.l1'],
    ]);
    estado('SUBSCRIBED');
    estado('CHANNEL_ERROR');
    estado('SUBSCRIBED');
    expect(h.onSincronizar).toHaveBeenCalledTimes(2);
    oyentes[0]!.fn({ new: { id: 'l1', estado: 'finalizado', producto_mostrado_id: null, mensajes_ocultos: ['m1'], playback_url: 'u1' } });
    expect(h.onLive).toHaveBeenCalledWith({ estado: 'finalizado', productoMostradoId: null, mensajesOcultos: ['m1'], playbackUrl: 'u1' });
    oyentes[1]!.fn({ new: { id: 'lp1', precio: 700, estado: 'reservado', vence_en: 'x', comprador_nombre: 'Ana P.', orden: 3, salio_en: null } });
    expect(h.onProducto).toHaveBeenCalledWith({ id: 'lp1', precio: 700, estado: 'reservado', venceEn: 'x', compradorNombre: 'Ana P.', orden: 3, salioEn: null });
    oyentes[2]!.fn({ new: { id: 'm3', es_vendedor: true, autor_nombre: 'Valeria R.', texto: 'c', created_at: '3' } });
    expect(h.onMensaje).toHaveBeenCalledWith({ id: 'm3', esVendedor: true, autorNombre: 'Valeria R.', texto: 'c', creadoEn: '3' });
    salir();
    expect(cliente.removeChannel).toHaveBeenCalledWith(canal);
  });

  it('autentica Realtime antes de unirse a un canal con sesión', async () => {
    const { cliente, orden, oyentes, estado } = clienteFalso(FILAS);
    const alCambiar = vi.fn();
    fuenteDe(cliente).suscribirReservas(alCambiar);
    expect(cliente.channel).not.toHaveBeenCalled();
    await conectar();
    expect(orden).toEqual(['setAuth', 'subscribe']);
    expect(oyentes.map((o) => [o.tabla, o.filtro])).toEqual([['live_reservas', 'comprador_id=eq.yo']]);
    estado('SUBSCRIBED');
    expect(alCambiar).toHaveBeenCalledTimes(1);
  });

  it('sin sesión se une sin esperar autenticación', () => {
    const { cliente, orden } = clienteFalso(FILAS);
    fuenteDe(cliente, null).suscribirLive('l1', eventos());
    expect(orden).toEqual(['subscribe']);
  });

  it('si se desuscribe mientras autentica no abre el canal', async () => {
    const { cliente, desuscribirSesion } = clienteFalso(FILAS);
    fuenteDe(cliente).suscribirReservas(() => {})();
    await conectar();
    expect(cliente.channel).not.toHaveBeenCalled();
    expect(desuscribirSesion).toHaveBeenCalled();
  });

  it('el error de sistema rehace el canal, y al confirmarse vuelve a leer', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { cliente, sistema, estado } = clienteFalso(FILAS);
      const alCambiar = vi.fn();
      const salir = fuenteDe(cliente).suscribirReservas(alCambiar);
      await vi.advanceTimersByTimeAsync(0);
      estado('SUBSCRIBED');
      sistema({ status: 'error', message: 'invalid column for filter comprador_id' });
      expect(cliente.removeChannel).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(cliente.channel).toHaveBeenCalledTimes(2);
      expect(cliente.realtime.setAuth).toHaveBeenCalledTimes(2);
      sistema({ status: 'error', message: 'otra vez' });
      await vi.advanceTimersByTimeAsync(1999);
      expect(cliente.channel).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(cliente.channel).toHaveBeenCalledTimes(3);
      alCambiar.mockClear();
      sistema({ status: 'ok', message: 'Subscribed to PostgreSQL' });
      expect(alCambiar).toHaveBeenCalledTimes(1);
      sistema({ status: 'error' });
      salir();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(cliente.channel).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('vuelve a autenticar al renovar la sesión o ingresar', async () => {
    const { cliente, sesion } = clienteFalso(FILAS);
    fuenteDe(cliente).suscribirReservas(() => {});
    await conectar();
    sesion('TOKEN_REFRESHED', 't2');
    sesion('SIGNED_IN', 't3');
    sesion('INITIAL_SESSION', 't4');
    expect(cliente.realtime.setAuth.mock.calls.map((c) => c[0])).toEqual([undefined, 't2', 't3']);
  });
});

describe('entregas en los lives', () => {
  it('cada producto lleva los puntos de quien vende', async () => {
    const { cliente } = clienteFalso({ ...FILAS, puntos_entrega: [{ vendedor_id: 'v1', dia: 6, desde: 10, hasta: 12, lugar: 'Plaza central' }] });
    expect((await fuenteDe(cliente).obtener('l1'))?.productos[0]?.entregas).toEqual([{ dia: 6, desde: 10, hasta: 12, lugar: 'Plaza central' }]);
  });

  it('si la lectura falla, el live abre igual', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { cliente } = clienteFalso(FILAS);
    const from = cliente.from;
    cliente.from = vi.fn((t: string) => {
      if (t === 'puntos_entrega') throw new Error('red');
      return from(t);
    }) as typeof from;
    expect((await fuenteDe(cliente).listar()).map((l) => [l.id, l.productos[0]?.entregas])).toEqual([['l1', undefined]]);
    vi.restoreAllMocks();
  });
});
