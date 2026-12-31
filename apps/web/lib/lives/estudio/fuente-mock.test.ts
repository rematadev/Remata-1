import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteEstudioMock } from './fuente-mock';

const memoria = () => {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
};

async function alAire(fuente = crearFuenteEstudioMock({ almacen: memoria(), demoraMs: 1000 })) {
  const creado = await fuente.crearLive('Muebles');
  const liveId = creado.ok ? creado.id! : '';
  const [sillon] = await fuente.catalogo();
  await fuente.agregarProducto(liveId, sillon.id, 650);
  const item = (await fuente.obtener(liveId))!.productos[0];
  await fuente.mostrar(liveId, item.id);
  await fuente.iniciar(liveId);
  return { fuente, liveId, item };
}

afterEach(() => vi.useRealTimers());

describe('estudio de muestra', () => {
  it('no deja abrir dos lives ni un precio que no supere la puja', async () => {
    const fuente = crearFuenteEstudioMock({ demoraMs: 0 });
    const primero = await fuente.crearLive('Uno');
    expect(await fuente.crearLive('Dos')).toMatchObject({ ok: false, codigo: 'LIVE_ABIERTO' });
    const sillon = (await fuente.catalogo()).find((p) => p.pujaMasAlta)!;
    expect(await fuente.agregarProducto(primero.ok ? primero.id! : '', sillon.id, sillon.pujaMasAlta!)).toMatchObject({ codigo: 'PRECIO_NO_SUPERA_PUJA' });
  });

  it('simula una reserva con aviso de pago y la confirma como venta', async () => {
    vi.useFakeTimers();
    const { fuente, liveId } = await alAire();
    await vi.advanceTimersByTimeAsync(2500);
    const [reserva] = await fuente.reservas();
    expect(reserva.compradorNombre).toBe('Rodrigo G.');
    expect(reserva.pagoReportadoEn).not.toBeNull();
    expect(await fuente.confirmarPago(reserva.id)).toEqual({ ok: true });
    expect(await fuente.reservas()).toEqual([]);
    expect((await fuente.obtener(liveId))!.productos[0].estado).toBe('vendido');
  });

  it('las reservas sobreviven al fin del live y a una recarga', async () => {
    vi.useFakeTimers();
    const almacen = memoria();
    const { fuente, liveId } = await alAire(crearFuenteEstudioMock({ almacen, demoraMs: 1000 }));
    await vi.advanceTimersByTimeAsync(1500);
    await fuente.finalizar(liveId);
    const otra = crearFuenteEstudioMock({ almacen, demoraMs: 0 });
    expect(await otra.liveAbierto()).toBeNull();
    expect(await otra.reservas()).toHaveLength(1);
  });

  it('confirmar tarde responde RESERVA_VENCIDA y libera el producto', async () => {
    vi.useFakeTimers();
    const { fuente, liveId } = await alAire();
    await vi.advanceTimersByTimeAsync(1500);
    const [reserva] = await fuente.reservas();
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(await fuente.confirmarPago(reserva.id)).toMatchObject({ ok: false, codigo: 'RESERVA_VENCIDA' });
    expect((await fuente.obtener(liveId))!.productos[0].estado).toBe('disponible');
  });
});

describe('estudio de muestra, vencidas', () => {
  it('lista las que vencieron, con el aviso de pago', async () => {
    vi.useFakeTimers();
    const { fuente } = await alAire();
    await vi.advanceTimersByTimeAsync(2500);
    expect(await fuente.vencidas()).toEqual([]);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    await fuente.vencer();
    expect(await fuente.vencidas()).toMatchObject([{ compradorNombre: 'Rodrigo G.', precio: 650, pagoReportado: true }]);
  });
});

describe('lista del estudio de muestra', () => {
  it('reordena el conjunto completo, inicia por el primero y no avanza dos veces desde el mismo producto', async () => {
    const fuente = crearFuenteEstudioMock({ demoraMs: 0 });
    const creado = await fuente.crearLive('Muebles');
    const liveId = creado.ok ? creado.id! : '';
    const catalogo = (await fuente.catalogo()).slice(0, 3);
    for (const p of catalogo) await fuente.agregarProducto(liveId, p.id, p.precioBase);
    const antes = (await fuente.obtener(liveId))!;
    const [a, b, c] = antes.productos;
    expect(await fuente.reordenar(liveId, [b.id])).toEqual({
      ok: false, codigo: 'LISTA_CAMBIO', error: 'La lista cambió. Actualizala y volvé a intentar.',
    });
    expect(await fuente.obtener(liveId)).toEqual(antes);
    expect(await fuente.reordenar(liveId, [b.id, c.id, a.id])).toEqual({ ok: true });
    await fuente.iniciar(liveId);
    expect((await fuente.obtener(liveId))?.productoMostradoId).toBe(b.id);
    expect(await fuente.pasarSiguiente(liveId, b.id)).toEqual({ ok: true, id: c.id });
    expect(await fuente.pasarSiguiente(liveId, b.id)).toEqual({ ok: true, id: c.id });
    expect(await fuente.pasarSiguiente(liveId, c.id)).toEqual({ ok: true, id: a.id });
    expect(await fuente.pasarSiguiente(liveId, a.id)).toEqual({ ok: true, id: null });
    expect((await fuente.obtener(liveId))?.productoMostradoId).toBeNull();
    expect(await fuente.mostrar(liveId, b.id)).toEqual({ ok: true });
    expect((await fuente.obtener(liveId))?.productoMostradoId).toBe(b.id);
  });

  it('edita la descripción y permite volver a agregar el producto quitado al final', async () => {
    const fuente = crearFuenteEstudioMock({ demoraMs: 0 });
    const creado = await fuente.crearLive('Muebles');
    const liveId = creado.ok ? creado.id! : '';
    const [p, siguiente] = await fuente.catalogo();
    await fuente.agregarProducto(liveId, p.id, 650);
    await fuente.agregarProducto(liveId, siguiente.id, 120);
    const antes = (await fuente.obtener(liveId))!;
    const [a, b] = antes.productos;
    expect(await fuente.editar(a.id, 700, 'corta')).toEqual({
      ok: false, codigo: 'DESCRIPCION_INVALIDA', error: 'La descripción tiene que tener entre 10 y 2000 caracteres.',
    });
    expect(await fuente.obtener(liveId)).toEqual(antes);
    expect(await fuente.editar(a.id, 700, '  Tapizado sin manchas.  ')).toEqual({ ok: true });
    expect(await fuente.quitar(a.id)).toEqual({ ok: true });
    expect((await fuente.obtener(liveId))?.productos.map((p) => p.id)).toEqual([b.id]);
    expect((await fuente.catalogo()).map((p) => p.id)).toContain(p.id);
    expect(await fuente.editar(a.id, 700, 'Tapizado sin manchas.')).toMatchObject({ codigo: 'PRODUCTO_QUITADO' });
    expect(await fuente.agregarProducto(liveId, p.id, 700)).toEqual({ ok: true, id: a.id });
    expect((await fuente.obtener(liveId))?.productos.find((p) => p.id === a.id)).toMatchObject({
      precio: 700, descripcion: 'Tapizado sin manchas.', salioEn: null, orden: 3,
    });
  });
});

describe('estudio de muestra, carga rápida', () => {
  const entrada = { solicitudId: 'sol-1', titulo: 'Florero de cerámica', precio: 80, condicion: 'buen_estado' as const, fotoRuta: 'muestra/a.jpg' };

  it('deja el producto en el live y en el catálogo, sin duplicar al reintentar', async () => {
    const fuente = crearFuenteEstudioMock({ almacen: memoria(), demoraMs: 0 });
    const creado = await fuente.crearLive('Muebles');
    const liveId = creado.ok ? creado.id! : '';
    const primera = await fuente.serviciosCarga!.crear({ ...entrada, liveId });
    expect(await fuente.serviciosCarga!.crear({ ...entrada, liveId })).toEqual(primera);
    const { productos } = (await fuente.obtener(liveId))!;
    expect(productos).toMatchObject([{ productoId: 'sol-1', titulo: 'Florero de cerámica', precio: 80, estado: 'disponible' }]);
    expect(primera).toMatchObject({ ok: true, productoId: 'sol-1', liveProductoId: productos[0].id });
    expect((await fuente.catalogo())[0]).toMatchObject({ id: 'sol-1', precioBase: 80, enSubasta: false });
    expect((await fuente.mostrar(liveId, productos[0].id)).ok).toBe(true);
  });

  it('sin live no crea nada', async () => {
    const fuente = crearFuenteEstudioMock({ almacen: memoria(), demoraMs: 0 });
    expect(await fuente.serviciosCarga!.crear({ ...entrada, liveId: 'otro' })).toMatchObject({ ok: false, codigo: 'LIVE_NO_ENCONTRADO' });
    expect(await fuente.catalogo()).toHaveLength(4);
  });
});

describe('tags de muestra', () => {
  it('junta repetidos, rechaza inválidos sin cambiar nada y no cambia un live finalizado', async () => {
    const fuente = crearFuenteEstudioMock({ demoraMs: 0 });
    const creado = await fuente.crearLive('Muebles');
    const id = creado.ok ? creado.id! : '';
    expect(await fuente.guardarTags(id, ['#Bebé', 'bebes', 'cunas'])).toEqual({ ok: true, tags: ['Bebé', 'cunas'], version: 1 });
    expect(await fuente.guardarTags(id, ['viejo'], 0)).toMatchObject({ ok: false, codigo: 'TAGS_DESACTUALIZADOS', version: 1 });
    expect(await fuente.guardarTags(id, ['x'])).toMatchObject({ ok: false, codigo: 'TAGS_INVALIDOS' });
    await fuente.finalizar(id);
    expect(await fuente.guardarTags(id, [])).toMatchObject({ ok: false, codigo: 'ESTADO_LIVE' });
    expect(await fuente.tags(id)).toEqual(['Bebé', 'cunas']);
  });
});
