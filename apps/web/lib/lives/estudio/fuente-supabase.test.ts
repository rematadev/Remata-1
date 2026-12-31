import { describe, expect, it, vi } from 'vitest';
import type { ClienteLives } from '@/lib/lives/feed/fuente-supabase';
import { crearFuenteEstudioSupabase } from './fuente-supabase';

type Fila = Record<string, unknown>;

function clienteFalso(tablas: Record<string, Fila[]>, respuesta: unknown = { ok: true }) {
  const filtros: string[] = [];
  const from = (tabla: string) => {
    let filas = tablas[tabla] ?? [];
    const consulta = {
      select: () => consulta,
      eq: (c: string, v: unknown) => { filtros.push(`${tabla}.${c}=${v}`); filas = filas.filter((f) => !(c in f) || f[c] === v); return consulta; },
      in: (c: string, v: unknown[]) => { filas = filas.filter((f) => !(c in f) || v.includes(f[c])); return consulta; },
      order: () => consulta,
      limit: () => consulta,
      then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok, mal),
    };
    return consulta;
  };
  const canal = { on: vi.fn(), subscribe: vi.fn() };
  canal.on.mockReturnValue(canal);
  canal.subscribe.mockReturnValue(canal);
  const rpc = vi.fn(async () => ({ data: respuesta, error: null }));
  const cliente = {
    from, rpc,
    channel: vi.fn(() => canal),
    removeChannel: vi.fn(),
    realtime: { setAuth: vi.fn(async () => {}) },
    auth: { onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })) },
  };
  return { cliente: cliente as unknown as ClienteLives & typeof cliente, rpc, filtros, canal };
}

const acciones = {
  prepararCanalLive: vi.fn(async () => ({ ok: true as const, ingestEndpoint: 'e', streamKey: 'k' })),
  finalizarLive: vi.fn(async () => ({ ok: true as const, canalPendiente: true })),
};
const fuente = (c: ClienteLives) => crearFuenteEstudioSupabase(c, 'yo', acciones);

describe('fuente Supabase del estudio', () => {
  it('lista el catálogo propio vendible con la puja más alta', async () => {
    const { cliente, filtros } = clienteFalso({
      productos: [
        { id: 'a', vendedor_id: 'yo', titulo: 'Sillón', fotos: ['f.jpg'], condicion: 'nuevo', precio_base: '650', moneda: 'BOB', estado: 'en_subasta', subcategoria_id: 'hogar-muebles' },
        { id: 'b', vendedor_id: 'yo', titulo: 'Lámpara', fotos: null, condicion: 'nuevo', precio_base: 120, moneda: 'BOB', estado: 'borrador' },
        { id: 'c', vendedor_id: 'yo', titulo: 'Vendido', fotos: [], condicion: 'nuevo', precio_base: 1, moneda: 'BOB', estado: 'vendido' },
        { id: 'd', vendedor_id: 'otro', titulo: 'Ajeno', fotos: [], condicion: 'nuevo', precio_base: 1, moneda: 'BOB', estado: 'borrador' },
      ],
      subastas: [{ producto_id: 'a', precio_actual: '480', total_pujas: 3 }],
    });
    const catalogo = await fuente(cliente).catalogo();
    expect(catalogo.map((p) => p.id)).toEqual(['a', 'b']);
    expect(catalogo[0]).toMatchObject({ subcategoria: 'Muebles', precioBase: 650, enSubasta: true, pujaMasAlta: 480, foto: 'f.jpg' });
    expect(catalogo[1]).toMatchObject({ enSubasta: false, pujaMasAlta: null, foto: null });
    expect(filtros).toContain('productos.vendedor_id=yo');
  });

  it('lista las reservas propias vencidas y liberadas hace poco', async () => {
    const fila = { live_id: 'l', live_producto_id: 'lp', producto_id: 'a', precio: '650', moneda: 'BOB', vendedor_id: 'yo' };
    const reciente = new Date().toISOString();
    const { cliente, filtros } = clienteFalso({
      live_reservas: [
        { ...fila, id: 'r1', estado: 'vencida', pago_reportado_en: 'P', resuelta_en: reciente },
        { ...fila, id: 'r0', estado: 'vencida', pago_reportado_en: null, resuelta_en: '2020-01-01T00:00:00Z' },
        { ...fila, id: 'r2', estado: 'liberada', pago_reportado_en: null, resuelta_en: reciente },
      ],
      productos: [{ id: 'a', titulo: 'Sillón' }],
    });
    expect(await fuente(cliente).vencidas()).toEqual([
      { id: 'r1', titulo: 'Sillón', precio: 650, moneda: 'BOB', pagoReportado: true, compradorNombre: null, liveId: 'l', liveProductoId: 'lp', estado: 'vencida', resueltaEn: reciente },
      { id: 'r2', titulo: 'Sillón', precio: 650, moneda: 'BOB', pagoReportado: false, compradorNombre: null, liveId: 'l', liveProductoId: 'lp', estado: 'liberada', resueltaEn: reciente },
    ]);
    expect(filtros).toContain('live_reservas.vendedor_id=yo');
  });

  it('lista solo las reservas abiertas como vendedor, con el nombre corto', async () => {
    const reserva = { id: 'r1', live_id: 'l', live_producto_id: 'lp', producto_id: 'a', subasta_id: 's', precio: '650', moneda: 'BOB', vence_en: 'V', pago_reportado_en: null, vendedor_id: 'yo', estado: 'abierta' };
    const { cliente } = clienteFalso({
      live_reservas: [reserva, { ...reserva, id: 'r2', estado: 'vencida' }, { ...reserva, id: 'r3', vendedor_id: 'otro' }],
      live_productos: [{ id: 'lp', comprador_nombre: 'Rodrigo G.' }],
      productos: [{ id: 'a', titulo: 'Sillón', fotos: [] }],
    });
    expect(await fuente(cliente).reservas()).toEqual([
      { id: 'r1', liveId: 'l', liveProductoId: 'lp', precio: 650, moneda: 'BOB', venceEn: 'V', pagoReportadoEn: null, enSubasta: true, titulo: 'Sillón', foto: null, compradorNombre: 'Rodrigo G.' },
    ]);
  });

  it('encuentra el live propio sin finalizar', async () => {
    const vacio = clienteFalso({ lives: [{ id: 'viejo', vendedor_id: 'yo', estado: 'finalizado' }] });
    expect(await fuente(vacio.cliente).liveAbierto()).toBeNull();
  });

  it.each([
    ['crearLive', ['Muebles'], 'crear_live', { p_titulo: 'Muebles' }],
    ['agregarProducto', ['l', 'a', 650], 'agregar_producto_live', { p_live_id: 'l', p_producto_id: 'a', p_precio: 650 }],
    ['actualizarPrecio', ['lp', 700], 'actualizar_precio_live', { p_live_producto_id: 'lp', p_precio: 700 }],
    ['mostrar', ['l', null], 'mostrar_producto_live', { p_live_id: 'l', p_live_producto_id: null }],
    ['iniciar', ['l'], 'iniciar_live', { p_live_id: 'l' }],
    ['confirmarPago', ['r'], 'confirmar_pago_reserva', { p_reserva_id: 'r' }],
    ['enviarMensaje', ['l', 'Hola'], 'enviar_mensaje_live', { p_live_id: 'l', p_texto: 'Hola' }],
    ['ocultarMensaje', ['m'], 'ocultar_mensaje_live', { p_mensaje_id: 'm' }],
  ] as const)('%s llama a %s', async (metodo, args, funcion, parametros) => {
    const { cliente, rpc } = clienteFalso({}, { ok: true, live_id: 'nuevo' });
    const resultado = await (fuente(cliente)[metodo] as (...a: unknown[]) => Promise<{ ok: boolean }>)(...args);
    expect(rpc).toHaveBeenCalledWith(funcion, parametros);
    expect(resultado.ok).toBe(true);
  });

  it.each([null, 'actual'])('devuelve el producto que quedó en pantalla: %s', async (id) => {
    const { cliente, rpc } = clienteFalso({}, { ok: true, live_producto_id: id });
    expect(await fuente(cliente).pasarSiguiente('l', 'anterior')).toEqual({ ok: true, id });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('pasar_siguiente_live', { p_live_id: 'l', p_desde: 'anterior' });
  });

  it('propaga LISTA_CAMBIO y usa las firmas completas de editar y quitar', async () => {
    const resultado = { ok: false, codigo: 'LISTA_CAMBIO', error: 'La lista cambió. Actualizala y volvé a intentar.' };
    const { cliente, rpc } = clienteFalso({}, resultado);
    expect(await fuente(cliente).reordenar('l', ['b', 'a'])).toEqual(resultado);
    expect(rpc).toHaveBeenLastCalledWith('reordenar_productos_live', { p_live_id: 'l', p_ids: ['b', 'a'] });
    await fuente(cliente).editar('a', 700, 'Tapizado sin manchas.');
    expect(rpc).toHaveBeenLastCalledWith('editar_producto_live', { p_live_producto_id: 'a', p_precio: 700, p_descripcion: 'Tapizado sin manchas.' });
    await fuente(cliente).quitar('b');
    expect(rpc).toHaveBeenLastCalledWith('quitar_producto_live', { p_live_producto_id: 'b' });
  });

  it('devuelve el código y el mensaje del servidor', async () => {
    const { cliente } = clienteFalso({}, { ok: false, codigo: 'RESERVA_VENCIDA', error: 'La reserva venció.' });
    expect(await fuente(cliente).confirmarPago('r')).toEqual({ ok: false, codigo: 'RESERVA_VENCIDA', error: 'La reserva venció.' });
  });

  it('usa las acciones de servidor para el canal y el cierre', async () => {
    const { cliente } = clienteFalso({});
    expect(await fuente(cliente).prepararCanal('l')).toMatchObject({ streamKey: 'k' });
    expect(await fuente(cliente).finalizar('l')).toEqual({ ok: true });
    expect(acciones.finalizarLive).toHaveBeenCalledWith('l');
  });

  it('escucha las reservas propias como vendedor con el canal autenticado', async () => {
    const { cliente, canal } = clienteFalso({});
    const salir = fuente(cliente).suscribirReservas(() => {});
    await new Promise((r) => setTimeout(r, 0));
    expect(cliente.realtime.setAuth).toHaveBeenCalled();
    expect(canal.on).toHaveBeenCalledWith('postgres_changes', expect.objectContaining({ table: 'live_reservas', filter: 'vendedor_id=eq.yo' }), expect.any(Function));
    salir();
    expect(cliente.removeChannel).toHaveBeenCalled();
  });
});

describe('tags en Supabase', () => {
  it('los lee del live en orden y sin pedir todas las columnas', async () => {
    const { cliente, filtros } = clienteFalso({ live_tags: [{ live_id: 'l', tag: 'bebé' }, { live_id: 'otro', tag: 'ajeno' }] });
    expect(await fuente(cliente).tags('l')).toEqual(['bebé']);
    expect(filtros).toContain('live_tags.live_id=l');
  });

  it('guarda por función y devuelve la lista o el error del servidor', async () => {
    const bien = clienteFalso({}, { ok: true, tags: ['bebé'], version: 4 });
    expect(await fuente(bien.cliente).guardarTags('l', ['bebé', 'bebe'], 3)).toEqual({ ok: true, tags: ['bebé'], version: 4 });
    expect(bien.rpc).toHaveBeenCalledWith('guardar_tags_live', { p_live_id: 'l', p_tags: ['bebé', 'bebe'], p_version: 3 });
    const viejo = clienteFalso({}, { ok: false, codigo: 'TAGS_DESACTUALIZADOS', error: 'Cambiaron.', version: 7 });
    expect(await fuente(viejo.cliente).guardarTags('l', ['x'], 3)).toEqual({ ok: false, codigo: 'TAGS_DESACTUALIZADOS', error: 'Cambiaron.', version: 7 });
    const mal = clienteFalso({}, { ok: false, codigo: 'TAG_RETIRADO', error: 'Remata quitó ese tag.' });
    expect(await fuente(mal.cliente).guardarTags('l', ['x'])).toEqual({ ok: false, codigo: 'TAG_RETIRADO', error: 'Remata quitó ese tag.' });
  });
});
