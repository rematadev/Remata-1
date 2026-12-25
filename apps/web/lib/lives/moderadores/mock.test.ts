import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearLivesMock, MOCK_LIVE_CASA } from '@/lib/mocks/lives';
import { agruparProductosLive } from '../feed/lista-productos';
import { crearFuenteEstudioMock } from '../estudio/fuente-mock';
import { almacenEstudioModeracionMock, CASOS_INVITACION_MOCK, crearModeracionMock, guardarLiveModeracionMock,
  mensajesModeracionMock, observarModeracionMock } from './mock';
import { estadoModerador, SIN_PERMISOS } from './modelo';

const chat = { ...SIN_PERMISOS, puede_chat: true };
const productos = { ...SIN_PERMISOS, puede_productos: true };
const titulo = 'Hallazgos para tu casa';
const id = MOCK_LIVE_CASA;
const guardar = (estado: 'preparando' | 'en_vivo' | 'finalizado') => {
  const { lives, mensajes } = crearLivesMock(Date.now());
  guardarLiveModeracionMock({ ...lives[0], titulo, estado }, mensajes[id]);
};

afterEach(() => window.localStorage.clear());

describe('fuente de muestra de moderadores', () => {
  it('invita, consume una vez, cambia permisos y muestra una baja en la misma suscripción', async () => {
    guardar('preparando');
    const vendedor = crearModeracionMock(true);
    const ayuda = crearModeracionMock();
    const eventos: string[] = [];
    const desuscribir = ayuda.suscribir(id, 'ayuda', () => { eventos.push('cambio'); });
    const r = await vendedor.gestionar(id, { tipo: 'crear', permisos: chat, nota: 'Mi equipo' });
    if (!r.ok || !r.token) throw Error('No se creó el enlace');
    expect((await vendedor.gestion(id)).invitaciones[0].nota).toBe('Mi equipo');
    expect(await ayuda.ver(r.token)).not.toHaveProperty('nota');
    expect(await ayuda.aceptar({ token: r.token })).toEqual({ ok: true, live_id: id });
    expect(await ayuda.aceptar({ token: r.token })).toMatchObject({ ok: false, codigo: 'INVITACION_USADA' });
    const antes = await ayuda.ayuda(id);
    expect(estadoModerador(antes.live?.estado ?? null, antes.miembro)).toBe('espera');
    if (!antes.miembro) throw Error('No se dio de alta');
    guardar('en_vivo');
    expect(await ayuda.enviar(id, 'Buenas')).toEqual({ ok: true });
    expect((await ayuda.ayuda(id)).mensajes.at(-1)).toMatchObject({ texto: 'Buenas', esModerador: true });
    const mensajeVendedor = (await ayuda.ayuda(id)).mensajes.find((m) => m.esVendedor);
    if (!mensajeVendedor) throw Error('Falta el mensaje de vendedor');
    expect(await ayuda.ocultar(id, mensajeVendedor.id)).toMatchObject({ ok: false, codigo: 'MENSAJE_DEL_VENDEDOR' });
    expect((await ayuda.ayuda(id)).mensajes).toContainEqual(mensajeVendedor);
    await vendedor.gestionar(id, { tipo: 'permisos', usuario: antes.miembro.usuario_id, permisos: productos });
    expect(await ayuda.enviar(id, 'No sale')).toMatchObject({ ok: false });
    expect((await ayuda.ayuda(id)).miembro).toMatchObject(productos);
    await vendedor.gestionar(id, { tipo: 'quitar', usuario: antes.miembro.usuario_id });
    const despues = await ayuda.ayuda(id);
    expect(estadoModerador(despues.live?.estado ?? null, despues.miembro)).toBe('baja');
    expect(eventos).toHaveLength(6);
    expect((await vendedor.gestion(id)).actividad.map((a) => a.accion)).toEqual(['moderador_baja', 'moderador_permisos', 'moderador_alta', 'invitacion_creada']);
    desuscribir();
  });

  it('conserva las invitaciones y la actividad si la persona no es elegible', async () => {
    const mock = crearModeracionMock();
    for (const [token, codigo] of [[CASOS_INVITACION_MOCK.vendedor, 'MODERADOR_ES_VENDEDOR'], [CASOS_INVITACION_MOCK.reserva, 'MODERADOR_CON_RESERVA'],
      [CASOS_INVITACION_MOCK.verificar, 'NO_VERIFICADO']] as const) {
      const r = await mock.ver(token);
      expect(await mock.aceptar({ token })).toMatchObject({ ok: false, codigo });
      expect(await mock.ver(token)).toEqual(r);
    }
    expect((await mock.gestion(id)).actividad).toEqual([]);
  });

  it('comparte la lista y la actividad con el estudio sin autorizar cambios al perder Productos', async () => {
    const estudio = crearFuenteEstudioMock({ almacen: almacenEstudioModeracionMock, demoraMs: 0,
      moderacion: { guardar: guardarLiveModeracionMock, mensajes: mensajesModeracionMock, observar: observarModeracionMock } });
    const creado = await estudio.crearLive('Live para el equipo');
    if (!creado.ok || !creado.id) throw Error('Falta el live');
    const liveId = creado.id;
    const vendedor = crearModeracionMock(true);
    const ayuda = crearModeracionMock();
    const cambios: string[] = [];
    const dejar = estudio.suscribirLive(liveId, { onLive() {}, onProducto() {}, onMensaje() {}, onSincronizar() { cambios.push('cambio'); } });
    const invitacion = await vendedor.gestionar(liveId, { tipo: 'crear', permisos: productos, nota: '' });
    if (!invitacion.ok || !invitacion.token) throw Error('Falta la invitación');
    expect(await ayuda.aceptar({ token: invitacion.token })).toEqual({ ok: true, live_id: liveId });
    const catalogo = await ayuda.catalogoProductos(liveId);
    if (!catalogo.ok) throw Error(catalogo.error);
    const [uno, dos] = catalogo.productos;
    expect(await ayuda.gestionarProducto(liveId, { tipo: 'agregar', id: uno.id, precio: uno.precioBase })).toEqual({ ok: true });
    expect(await ayuda.gestionarProducto(liveId, { tipo: 'agregar', id: dos.id, precio: dos.precioBase })).toEqual({ ok: true });
    const lista = agruparProductosLive((await estudio.obtener(liveId))!).siguientes;
    expect(lista.map((p) => p.productoId)).toEqual([uno.id, dos.id]);
    const [a, b] = lista;
    expect(await ayuda.gestionarProducto(liveId, { tipo: 'ordenar', ids: [b.id, a.id] })).toEqual({ ok: true });
    expect(await ayuda.gestionarProducto(liveId, { tipo: 'editar', id: a.id, precio: 950, descripcion: 'Lista para entregar.' })).toEqual({ ok: true });
    expect(agruparProductosLive((await estudio.obtener(liveId))!).siguientes).toMatchObject([{ id: b.id }, { id: a.id, precio: 950, descripcion: 'Lista para entregar.' }]);
    expect(await ayuda.gestionarProducto(liveId, { tipo: 'quitar', id: b.id })).toEqual({ ok: true });
    expect((await estudio.obtener(liveId))?.productos).toMatchObject([{ id: a.id }]);
    expect((await ayuda.catalogoProductos(liveId))).toMatchObject({ productos: expect.arrayContaining([expect.objectContaining({ id: dos.id })]) });
    const miembro = (await ayuda.ayuda(liveId)).miembro!;
    expect((await vendedor.gestion(liveId)).actividad.slice(0, 5).map(({ accion, actor_id }) => [accion, actor_id])).toEqual(
      ['producto_quitado', 'producto_editado', 'productos_reordenados', 'producto_agregado', 'producto_agregado'].map((accion) => [accion, miembro.usuario_id]));
    await vendedor.gestionar(liveId, { tipo: 'permisos', usuario: miembro.usuario_id, permisos: chat });
    const antes = { actividad: (await vendedor.gestion(liveId)).actividad, live: await estudio.obtener(liveId), cambios: cambios.length };
    expect(await ayuda.listaProductos(liveId)).toMatchObject({ ok: false, codigo: 'LIVE_NO_ENCONTRADO' });
    expect(await ayuda.catalogoProductos(liveId)).toMatchObject({ ok: false, codigo: 'LIVE_NO_ENCONTRADO' });
    expect(await ayuda.gestionarProducto(liveId, { tipo: 'quitar', id: a.id })).toMatchObject({ ok: false, codigo: 'LIVE_NO_ENCONTRADO' });
    expect({ actividad: (await vendedor.gestion(liveId)).actividad, live: await estudio.obtener(liveId), cambios: cambios.length }).toEqual(antes);
    dejar();
  });

  it.each([false, true])('comparte la reserva y registra el actor de una venta del estudio (vendedor: %s)', async (vende) => {
    vi.useFakeTimers();
    try {
      const estudio = crearFuenteEstudioMock({ almacen: almacenEstudioModeracionMock, demoraMs: 100,
        moderacion: { guardar: guardarLiveModeracionMock, mensajes: mensajesModeracionMock, observar: observarModeracionMock } });
      const creado = await estudio.crearLive('Live para confirmar pagos');
      if (!creado.ok || !creado.id) throw Error('Falta el live');
      const liveId = creado.id;
      const vendedor = crearModeracionMock(true);
      const ayuda = crearModeracionMock();
      const dejar = estudio.suscribirLive(liveId, { onLive() {}, onProducto() {}, onMensaje() {}, onSincronizar() {} });
      try {
        const invitacion = await vendedor.gestionar(liveId, { tipo: 'crear', permisos: productos, nota: '' });
        if (!invitacion.ok || !invitacion.token) throw Error('Falta la invitación');
        expect(await ayuda.aceptar({ token: invitacion.token })).toEqual({ ok: true, live_id: liveId });
        const usuario = (await ayuda.ayuda(liveId)).miembro!.usuario_id;
        expect(await estudio.agregarProducto(liveId, 'lampara', 120)).toMatchObject({ ok: true });
        expect(await estudio.iniciar(liveId)).toEqual({ ok: true });
        await vi.advanceTimersByTimeAsync(100);
        const [reserva] = await estudio.reservas();
        const antes = (await vendedor.gestion(liveId)).actividad;
        expect(await ayuda.listaPagos(liveId)).toMatchObject({ ok: false, codigo: 'LIVE_NO_ENCONTRADO' });
        expect(await ayuda.confirmarPago(reserva.id)).toMatchObject({ ok: false, codigo: 'RESERVA_NO_ENCONTRADA' });
        expect(await estudio.reservas()).toEqual([reserva]);
        expect((await vendedor.gestion(liveId)).actividad).toEqual(antes);
        expect(await vendedor.gestionar(liveId, { tipo: 'permisos', usuario, permisos: { ...productos, puede_vendido: true } })).toEqual({ ok: true });
        expect(await ayuda.listaPagos(liveId)).toMatchObject({ ok: true, pagos: [{ reserva_id: reserva.id, pago_reportado_en: null, vendido: false }] });
        await vi.advanceTimersByTimeAsync(100);
        expect(await ayuda.listaPagos(liveId)).toMatchObject({ ok: true, pagos: [{ reserva_id: reserva.id, pago_reportado_en: expect.any(String) }] });
        expect(await (vende ? estudio : ayuda).confirmarPago(reserva.id)).toEqual({ ok: true });
        expect(await estudio.reservas()).toEqual([]);
        expect((await estudio.obtener(liveId))?.productos).toMatchObject([{ id: reserva.liveProductoId, estado: 'vendido', venceEn: null }]);
        expect(await ayuda.listaProductos(liveId)).toMatchObject({ ok: true, productos: [{ id: reserva.liveProductoId, estado: 'vendido' }] });
        expect(await ayuda.listaPagos(liveId)).toMatchObject({ ok: true, pagos: [{ reserva_id: reserva.id, vendido: true }] });
        expect(await ayuda.confirmarPago(reserva.id)).toMatchObject({ ok: false, codigo: 'RESERVA_CERRADA' });
        expect((await vendedor.gestion(liveId)).actividad.filter((a) => a.accion === 'producto_vendido')).toMatchObject([
          { actor_id: vende ? 'muestra' : usuario, live_producto_id: reserva.liveProductoId },
        ]);
      } finally { dejar(); }
    } finally { vi.useRealTimers(); }
  });

  it('al volver a sumar sin elección no activa Vendido; rechazar retira la invitación dirigida', async () => {
    guardar('preparando');
    const vendedor = crearModeracionMock(true);
    const ayuda = crearModeracionMock();
    const lista = await vendedor.gestion(id);
    const anterior = lista.previos.find((p) => p.nombre === 'Diego M.');
    if (!anterior) throw Error('Falta un moderador previo');
    expect(await vendedor.gestionar(id, { tipo: 'volver', usuario: anterior.usuario_id })).toMatchObject({ ok: true });
    const dirigida = (await ayuda.misAyudas()).invitaciones.find((i) => i.live_id === id);
    expect(dirigida).toMatchObject(chat);
    if (!dirigida) throw Error('Falta la invitación dirigida');
    expect(await ayuda.rechazar(dirigida.invitacion_id)).toEqual({ ok: true });
    expect((await ayuda.misAyudas()).invitaciones.map((i) => i.invitacion_id)).not.toContain(dirigida.invitacion_id);
    expect((await vendedor.gestion(id)).actividad[0].accion).toBe('invitacion_rechazada');
  });

  it('invita por nombre de usuario; la persona acepta sin enlace y el live le queda a mano', async () => {
    guardar('preparando');
    const vendedor = crearModeracionMock(true);
    const ayuda = crearModeracionMock();
    const invitar = (nombreUsuario: string) => vendedor.gestionar(id, { tipo: 'usuario', nombreUsuario, permisos: { ...SIN_PERMISOS, puede_chat: true } });
    expect(await invitar('nadie')).toMatchObject({ codigo: 'USUARIO_NO_ENCONTRADO' });
    expect(await invitar('valeria')).toMatchObject({ codigo: 'MODERADOR_ES_VENDEDOR' });
    const r = await invitar(' @Diego ');
    expect(r).toMatchObject({ ok: true });
    expect('token' in r && r.token).toBeFalsy();
    expect(await invitar('diego')).toMatchObject({ codigo: 'INVITACION_YA_PENDIENTE' });
    const invitacion = (await ayuda.misAyudas()).invitaciones.find((i) => i.live_id === id);
    if (!invitacion) throw Error('Falta la invitación');
    expect(await ayuda.aceptar({ id: invitacion.invitacion_id })).toEqual({ ok: true, live_id: id });
    const despues = await ayuda.misAyudas();
    expect(despues.invitaciones.some((i) => i.live_id === id)).toBe(false);
    expect(despues.ayudando.map((a) => a.live_id)).toContain(id);
    expect(await invitar('diego')).toMatchObject({ codigo: 'MODERADOR_YA_ACTIVO' });
  });

  it('no deja insistir por usuario con quien rechazó', async () => {
    guardar('preparando');
    const vendedor = crearModeracionMock(true);
    const ayuda = crearModeracionMock();
    const accion = { tipo: 'usuario' as const, nombreUsuario: 'diego', permisos: { ...SIN_PERMISOS, puede_chat: true } };
    await vendedor.gestionar(id, accion);
    const invitacion = (await ayuda.misAyudas()).invitaciones.find((i) => i.live_id === id);
    if (!invitacion) throw Error('Falta la invitación');
    await ayuda.rechazar(invitacion.invitacion_id);
    expect(await vendedor.gestionar(id, accion)).toMatchObject({ codigo: 'MODERADOR_RECHAZO' });
  });
});
