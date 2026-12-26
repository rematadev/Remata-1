import { crearLivesMock, MOCK_LIVE_MUSICA, MOCK_LIVE_ZAPAS } from '@/lib/mocks/lives';
import { crearFuenteEstudioMock } from '../estudio/fuente-mock';
import type { ProductoCatalogo, ReservaVencida, ReservaVendedor, Resultado } from '../estudio/types';
import type { Live, Mensaje, ProductoLive } from '../feed/types';
import type { Actividad, FuenteModeracion, Invitacion, Miembro, PagoModeracion } from './fuente';
import { falloModeracion, limpiarUsuario, nombresPermisos, SIN_PERMISOS, type Permisos } from './modelo';

const CLAVE = 'remata.lives.moderacion.mock';
const YO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MARTIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SOFIA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const VENDEDOR = 'muestra';
const CHAT = { ...SIN_PERMISOS, puede_chat: true };
const VENDIDO = { ...SIN_PERMISOS, puede_vendido: true };
const NOMBRES: Record<string, string> = { [YO]: 'Diego M.', [MARTIN]: 'Martín A.', [SOFIA]: 'Sofía L.', [VENDEDOR]: 'Vos' };

export const USUARIOS_MOCK: Record<string, string> = { diego: YO, martin: MARTIN, sofia: SOFIA, valeria: VENDEDOR };

export const CASOS_INVITACION_MOCK = {
  pendiente: '1'.repeat(32), usada: '2'.repeat(32), anulada: '3'.repeat(32), terminada: '4'.repeat(32),
  reserva: '5'.repeat(32), vendedor: '6'.repeat(32), verificar: '7'.repeat(32), ingresar: '8'.repeat(32),
};
const LIVE_FINAL = '44444444-4444-4444-8444-444444444444';
const ahora = () => new Date().toISOString();
const ok = { ok: true as const };
// En desarrollo, ?pagos=qr muestra el modo con QR.
const conQr = () => new URLSearchParams(window.location.search).get('pagos') === 'qr';
type Estado = { lives: Record<string, Live>; baseChat: Record<string, Mensaje[]>; chat: Record<string, Mensaje[]>;
  ocultos: Record<string, string[]>; miembros: Miembro[]; invitaciones: Invitacion[]; actividad: Actividad[];
  pagados: Record<string, PagoModeracion[]> };
const muestra = crearLivesMock(Date.now());
const CARPETA_MOCK = `${YO}/`;
const prefijoEstudio = 'remata-estudio-compartido:';
const claveEstudio = 'remata-estudio-muestra';
// El estudio ya persiste acá sus reservas y la lista. El adaptador solo guarda el historial que deja de devolver al cobrar.
type EstadoEstudio = { live: Live | null; reservas: ReservaVendedor[]; vencidas?: ReservaVencida[];
  vendidos: string[]; mensajes: Mensaje[]; serie: number; creados?: ProductoCatalogo[] };
const prefijoLive = (live: Live) => live.vendedorId === VENDEDOR ? '' : `${live.id}:`;
const estadoEstudio = (valor: string | null) => valor ? JSON.parse(valor) as EstadoEstudio : null;
function almacenEstudio(prefijo: string, actor?: string, semilla?: EstadoEstudio) {
  const ruta = (clave: string) => prefijoEstudio + prefijo + clave;
  let inicial = semilla;
  const getItem = (clave: string) => inicial ? JSON.stringify(inicial) : window.localStorage.getItem(ruta(clave));
  return {
    getItem,
    setItem(clave: string, valor: string) {
      const previo = actor ? estadoEstudio(getItem(clave)) : null;
      window.localStorage.setItem(ruta(clave), valor);
      inicial = undefined;
      if (previo && actor) registrarVenta(previo, JSON.parse(valor) as EstadoEstudio, actor);
    },
  };
}
export const almacenEstudioModeracionMock = almacenEstudio('', VENDEDOR);

function reservaMuestra(p: ProductoLive, comprador: string, venceEn: string): ReservaVendedor {
  return { id: `reserva-muestra-${p.liveId}-${p.id}`, liveId: p.liveId, liveProductoId: p.id,
    titulo: p.titulo, foto: p.foto, precio: p.precio, moneda: p.moneda, compradorNombre: comprador,
    venceEn, pagoReportadoEn: p.salioEn, enSubasta: p.pujaMasAlta !== null };
}
function pago(r: ReservaVendedor, vendido: boolean): PagoModeracion {
  return { reserva_id: r.id, live_producto_id: r.liveProductoId, titulo: r.titulo, foto: r.foto, precio: r.precio,
    moneda: r.moneda, comprador_nombre: r.compradorNombre, vendido, pago_reportado_en: r.pagoReportadoEn, vence_en: r.venceEn };
}
function reservasDelLive(live: Live, estudio: EstadoEstudio | null) {
  const reservas = estudio?.live?.id === live.id ? estudio.reservas : [];
  if (live.vendedorId === VENDEDOR) return reservas;
  // Los lives de ejemplo del feed ya traen productos reservados, antes de abrir cualquier estudio.
  return [...reservas, ...live.productos.flatMap((p) =>
    p.estado === 'reservado' && p.venceEn && p.compradorNombre && !reservas.some((r) => r.liveProductoId === p.id)
      ? [reservaMuestra(p, p.compradorNombre, p.venceEn)] : [])];
}

function nuevaInvitacion(live: string, permisos: Permisos, destinatario: string | null, token: string | null, nota: string | null): Invitacion {
  const { puede_chat, puede_productos, puede_vendido } = permisos;
  return { id: crypto.randomUUID(), live_id: live, destinatario_id: destinatario, token, nota, puede_chat, puede_productos, puede_vendido,
    estado: 'pendiente', created_at: ahora(), resuelta_en: null };
}
function inicial(): Estado {
  const casa = muestra.lives[0];
  const reservado = muestra.lives.flatMap((l) => l.productos).find((p) => p.estado === 'reservado');
  const live = reservado ? { ...casa, productos: [...casa.productos, { ...reservado, liveId: casa.id, orden: casa.productos.length + 1,
    salioEn: ahora() }] } : casa;
  const fin = { ...live, id: LIVE_FINAL, estado: 'finalizado' as const };
  const t = CASOS_INVITACION_MOCK;
  const invitaciones: Invitacion[] = [
    nuevaInvitacion(live.id, CHAT, null, t.pendiente, 'Diego'),
    { ...nuevaInvitacion(live.id, CHAT, null, t.usada, null), estado: 'aceptada', resuelta_en: ahora() },
    { ...nuevaInvitacion(live.id, CHAT, null, t.anulada, null), estado: 'anulada', resuelta_en: ahora() },
    { ...nuevaInvitacion(fin.id, CHAT, null, t.terminada, null), estado: 'caducada', resuelta_en: ahora() },
    nuevaInvitacion(MOCK_LIVE_MUSICA, CHAT, null, t.reserva, null),
    nuevaInvitacion(live.id, CHAT, null, t.vendedor, null),
    nuevaInvitacion(live.id, CHAT, null, t.verificar, null),
    nuevaInvitacion(live.id, CHAT, null, t.ingresar, null),
    nuevaInvitacion(MOCK_LIVE_ZAPAS, { ...CHAT, puede_productos: true }, YO, null, null),
  ];
  // Las filas dirigidas necesitan IDs estables incluso antes de la primera escritura.
  invitaciones.forEach((i, k) => { i.id = `55555555-5555-4555-8555-${String(k).padStart(12, '0')}`; });
  const velador = live.productos.find((p) => p.id === 'velador');
  const pagados = velador?.salioEn ? { [live.id]: [pago(reservaMuestra(velador, 'Carla M.', velador.salioEn), true)] } : {};
  return { lives: Object.fromEntries([live, ...muestra.lives.slice(1), fin].map((l) => [l.id, l])), baseChat: muestra.mensajes, chat: {}, ocultos: {}, miembros: [], invitaciones, actividad: [], pagados };
}
const plantilla = inicial();
function leer(): Estado {
  const guardado = window.localStorage.getItem(CLAVE);
  if (!guardado) return structuredClone(plantilla);
  const estado = JSON.parse(guardado) as Estado;
  estado.pagados ??= structuredClone(plantilla.pagados);
  return estado;
}
function guardar(e: Estado, id: string) {
  window.localStorage.setItem(CLAVE, JSON.stringify(e));
  window.dispatchEvent(new CustomEvent(CLAVE, { detail: id }));
}
function disponibles(e: Estado, id: string) {
  return [...(e.baseChat[id] ?? []), ...(e.chat[id] ?? [])].filter((m) =>
    !e.lives[id]?.mensajesOcultos.includes(m.id) && !e.ocultos[id]?.includes(m.id)).slice(-50);
}
export const mensajesModeracionMock = (id: string) => disponibles(leer(), id);
export function ocultosModeracionMock(id: string) {
  const e = leer();
  return [...(e.lives[id]?.mensajesOcultos ?? []), ...(e.ocultos[id] ?? [])];
}
export function guardarMensajeCompradorMock(id: string, mensaje: Mensaje) {
  const e = leer();
  if (!e.lives[id]) return;
  (e.chat[id] ??= []).push({ ...mensaje, esModerador: mensaje.autorNombre === 'Vos' && Boolean(miembroActivo(e, id, YO)?.puede_chat) });
  guardar(e, id);
}
export const moderaMock = (id: string) => miembroActivo(leer(), id, YO) !== undefined;
export const livesModeracionMock = () => Object.values(leer().lives).filter((l) => l.vendedorId === VENDEDOR);
function reflejarLive(e: Estado, live: Live) {
  e.lives[live.id] = { ...live, vendedorNombre: live.vendedorId === VENDEDOR ? 'Valeria Rojas' : live.vendedorNombre,
    poster: live.poster ?? muestra.lives[0].poster };
  if (live.estado === 'finalizado') e.invitaciones.forEach((i) => {
    if (i.live_id === live.id && i.estado === 'pendiente') resolver(i, 'caducada');
  });
}
export function guardarLiveModeracionMock(live: Live, chat: Mensaje[]) {
  const e = leer();
  reflejarLive(e, live);
  e.baseChat[live.id] = chat;
  guardar(e, live.id);
}
export function observarModeracionMock(id: string, cambiar: () => void) {
  const local = (e: Event) => { if (e instanceof CustomEvent && e.detail === id) cambiar(); };
  const otra = (e: StorageEvent) => { if (e.key === CLAVE) cambiar(); };
  window.addEventListener(CLAVE, local);
  window.addEventListener('storage', otra);
  return () => { window.removeEventListener(CLAVE, local); window.removeEventListener('storage', otra); };
}
function miembroActivo(e: Estado, live: string, persona: string) {
  if (!e.lives[live] || e.lives[live].estado === 'finalizado') return undefined;
  return e.miembros.find((m) => m.live_id === live && m.usuario_id === persona && !m.quitado_en);
}
function seguir(e: Estado, id: string, actor: string, accion: string, persona: string | null = null, invitacion: string | null = null,
  item: Pick<Actividad, 'live_producto_id' | 'producto_id'> = { live_producto_id: null, producto_id: null }) {
  e.actividad.unshift({ id: crypto.randomUUID(), live_id: id, actor_id: actor, accion, moderador_id: persona,
    invitacion_id: invitacion, created_at: ahora(), ...item, mensaje_id: null });
  guardar(e, id);
}
function registrarVenta(antes: EstadoEstudio, despues: EstadoEstudio, actor: string) {
  const live = despues.live;
  if (!live || antes.live?.id !== live.id) return;
  const reserva = antes.reservas.find((r) => !despues.reservas.some((s) => s.id === r.id) &&
    live.productos.some((p) => p.id === r.liveProductoId && p.estado === 'vendido'));
  if (!reserva) return;
  const e = leer();
  reflejarLive(e, live);
  (e.pagados[live.id] ??= []).push(pago(reserva, true));
  seguir(e, live.id, actor, 'producto_vendido', null, null, {
    live_producto_id: reserva.liveProductoId, producto_id: live.productos.find((p) => p.id === reserva.liveProductoId)?.productoId ?? null,
  });
}
const errorEstado = { pendiente: null, aceptada: 'INVITACION_USADA', anulada: 'INVITACION_ANULADA',
  rechazada: 'INVITACION_RECHAZADA', caducada: 'INVITACION_CADUCADA' };
function resolver(i: Invitacion, estado: Invitacion['estado']) { i.estado = estado; i.resuelta_en = ahora(); }

export function crearModeracionMock(esVendedor = false, reservaAbierta: (liveId: string) => boolean = () => false): FuenteModeracion {
  const previos = [ { usuario_id: YO, nombre: NOMBRES[YO], ...CHAT }, { usuario_id: MARTIN, nombre: NOMBRES[MARTIN], ...CHAT },
    { usuario_id: SOFIA, nombre: NOMBRES[SOFIA], ...VENDIDO } ];
  const publica = (e: Estado, i: Invitacion) => {
    const l = e.lives[i.live_id];
    return { estado: i.estado, vendedor_nombre: l.vendedorNombre, live_titulo: l.titulo, live_estado: l.estado,
      puede_chat: i.puede_chat, puede_productos: i.puede_productos, puede_vendido: i.puede_vendido };
  };
  const autorizado = (e: Estado, id: string) => esVendedor ? e.lives[id]?.estado !== 'finalizado' && Boolean(e.lives[id])
    : miembroActivo(e, id, YO)?.puede_productos === true;
  const editor = (live: Live) => crearFuenteEstudioMock({ demoraMs: 0, semilla: live, almacen: almacenEstudio(prefijoLive(live)) });
  const almacenado = (live: Live) => estadoEstudio(almacenEstudio(prefijoLive(live)).getItem(claveEstudio));
  const puedeVendido = (e: Estado, id: string) => miembroActivo(e, id, YO)?.puede_vendido === true;
  const noEncontrada = () => falloModeracion('RESERVA_NO_ENCONTRADA');
  const negado = () => falloModeracion('LIVE_NO_ENCONTRADO');
  const actor = esVendedor ? VENDEDOR : YO;
  function productoCambiado(id: string, live: Live, accion: string, item?: Live['productos'][number]) {
    const e = leer();
    reflejarLive(e, live);
    seguir(e, id, actor, accion, null, null, { live_producto_id: item?.id ?? null, producto_id: item?.productoId ?? null });
  }
  const subidas = new Set<string>();
  return {
    async pagosActivos() {
      return conQr();
    },
    async listaPagos(id) {
      const e = leer();
      if (esVendedor || !puedeVendido(e, id)) return negado();
      const live = e.lives[id];
      const abiertas = reservasDelLive(live, almacenado(live)).filter((r) => Date.parse(r.venceEn) > Date.now());
      const pagos = [...abiertas.map((r) => pago(r, false)), ...(e.pagados[id] ?? [])];
      return { ok: true, pagos: pagos.sort((a, b) => Number(a.vendido) - Number(b.vendido) ||
        Number(!a.pago_reportado_en) - Number(!b.pago_reportado_en) || Date.parse(a.vence_en) - Date.parse(b.vence_en)) };
    },
    async confirmarPago(id) {
      if (conQr()) return falloModeracion('PAGO_AUTOMATICO');
      const e = leer();
      const live = Object.values(e.lives).find((l) => {
        if (esVendedor ? l.vendedorId !== VENDEDOR : !puedeVendido(e, l.id)) return false;
        const estudio = almacenado(l);
        return reservasDelLive(l, estudio).some((r) => r.id === id) ||
          estudio?.vencidas?.some((r) => r.id === id && r.liveId === l.id) || e.pagados[l.id]?.some((r) => r.reserva_id === id);
      });
      if (!live) return noEncontrada();
      // Los productos de ejemplo necesitan un catálogo inicial; el editor ya sabe armarlo.
      const creados = !almacenado(live) && live.vendedorId !== VENDEDOR
        ? (await editor(live).catalogo()).filter((p) => live.productos.some((l) => l.productoId === p.id)) : [];
      const fresco = leer();
      if (!esVendedor && !puedeVendido(fresco, live.id)) return noEncontrada();
      if (fresco.pagados[live.id]?.some((r) => r.reserva_id === id)) return falloModeracion('RESERVA_CERRADA');
      const lista = fresco.lives[live.id];
      const estudio = almacenado(lista);
      if (estudio?.vencidas?.some((r) => r.id === id && r.liveId === live.id && r.estado !== 'liberada')) return falloModeracion('RESERVA_VENCIDA');
      const reservas = reservasDelLive(lista, estudio);
      if (!reservas.some((r) => r.id === id)) return falloModeracion('RESERVA_CERRADA');
      const semilla = lista.vendedorId === VENDEDOR ? undefined : {
        vendidos: lista.productos.filter((p) => p.estado === 'vendido').map((p) => p.productoId), mensajes: [], serie: 0, creados,
        ...estudio, live: lista, reservas,
      };
      const fuente = crearFuenteEstudioMock({ demoraMs: 0, semilla: lista, almacen: almacenEstudio(prefijoLive(lista), actor, semilla) });
      const r = await fuente.confirmarPago(id);
      if (r.ok) return ok;
      if (r.codigo === 'RESERVA_VENCIDA') {
        const nuevo = (await fuente.obtener(live.id))!;
        const estado = leer();
        reflejarLive(estado, nuevo);
        guardar(estado, live.id);
      }
      return falloModeracion(r.codigo ?? undefined);
    },
    async sinRecompra(id) {
      const e = leer();
      return autorizado(e, id) ? { ok: true, personas: await editor(e.lives[id]).sinRecompra(id) } : negado();
    },
    async permitirRecompra(id, reserva) {
      const e = leer();
      if (!autorizado(e, id)) return negado();
      const r = await editor(e.lives[id]).permitirRecompra(reserva);
      return r.ok ? ok : falloModeracion(r.codigo ?? undefined);
    },
    async listaProductos(id) {
      const e = leer();
      if (!autorizado(e, id)) return negado();
      const { productos, productoMostradoId } = e.lives[id];
      return { ok: true, productos, productoMostradoId };
    },
    async catalogoProductos(id) {
      const e = leer();
      if (!autorizado(e, id)) return negado();
      const live = e.lives[id];
      const enElLive = new Set(live.productos.map((p) => p.productoId));
      return { ok: true, productos: (await editor(live).catalogo()).filter((p) => !enElLive.has(p.id)) };
    },
    async gestionarProducto(id, a) {
      const e = leer();
      if (!autorizado(e, id)) return negado();
      const live = e.lives[id];
      const antes = live.productoMostradoId;
      const item = 'id' in a ? live.productos.find((p) => p.id === a.id) : undefined;
      if (a.tipo === 'quitar' && !esVendedor && live.productoMostradoId === a.id) return falloModeracion('MODERADOR_NO_PUEDE_MOSTRAR');
      const fuente = editor(live);
      const resultado: Resultado | Awaited<ReturnType<typeof fuente.pasarSiguiente>> = await (a.tipo === 'agregar' ? fuente.agregarProducto(id, a.id, a.precio)
        : a.tipo === 'editar' ? fuente.editar(a.id, a.precio, a.descripcion)
          : a.tipo === 'quitar' ? fuente.quitar(a.id)
            : a.tipo === 'mostrar' ? fuente.mostrar(id, a.id)
              : a.tipo === 'pasar' ? fuente.pasarSiguiente(id, a.desde) : fuente.reordenar(id, a.ids));
      if (!resultado.ok) return { ...resultado, codigo: resultado.codigo ?? 'ERROR' };
      const nuevo = (await fuente.obtener(id))!;
      const hechos = { agregar: 'producto_agregado', editar: 'producto_editado', quitar: 'producto_quitado', ordenar: 'productos_reordenados',
        mostrar: 'producto_mostrado', pasar: nuevo.productoMostradoId ? 'producto_mostrado' : 'producto_ocultado' };
      if ((a.tipo === 'pasar' || a.tipo === 'mostrar') && nuevo.productoMostradoId === antes) return ok;
      productoCambiado(id, nuevo, hechos[a.tipo], a.tipo === 'agregar' ? nuevo.productos.find((p) => p.id === resultado.id)
        : a.tipo === 'pasar' ? nuevo.productos.find((p) => p.id === (nuevo.productoMostradoId ?? antes)) : item);
      return ok;
    },
    serviciosCarga: {
      async subir(ruta) {
        if (!ruta.startsWith(CARPETA_MOCK)) return { ok: false, error: 'Subí la foto a tu carpeta.' };
        subidas.add(ruta);
        return ok;
      },
      async crear(datos) {
        const id = datos.liveId;
        const e = leer();
        if (!autorizado(e, id)) return negado();
        if (!subidas.has(datos.fotoRuta)) return { ok: false, codigo: 'FOTO_INVALIDA', error: 'Volvé a subir la foto.' };
        const fuente = editor(e.lives[id]);
        const anterior = (await fuente.obtener(id))?.productos.some((p) => p.productoId === datos.solicitudId);
        const r = await fuente.serviciosCarga!.crear(datos);
        if (r.ok && !anterior) {
          const live = (await fuente.obtener(id))!;
          productoCambiado(id, live, 'producto_creado', live.productos.find((p) => p.id === r.liveProductoId));
        }
        return r;
      },
    },
    async gestion(id) {
      const e = leer();
      return { miembros: e.miembros.filter((m) => m.live_id === id), invitaciones: e.invitaciones.filter((i) => i.live_id === id && i.estado === 'pendiente'),
        actividad: e.actividad.filter((a) => a.live_id === id).slice(0, 30), previos, nombres: NOMBRES };
    },
    async misAyudas() {
      const e = leer();
      const invitaciones = e.invitaciones.filter((i) => i.destinatario_id === YO && i.estado === 'pendiente' && e.lives[i.live_id].estado !== 'finalizado')
        .map((i) => ({ ...publica(e, i), invitacion_id: i.id, live_id: i.live_id }));
      const ayudando = e.miembros.filter((m) => m.usuario_id === YO && miembroActivo(e, m.live_id, YO)).map((m) => {
        const live = e.lives[m.live_id];
        return { live_id: m.live_id, vendedor_nombre: live.vendedorNombre, live_titulo: live.titulo, live_estado: live.estado,
          puede_chat: m.puede_chat, puede_productos: m.puede_productos, puede_vendido: m.puede_vendido };
      });
      return { invitaciones, ayudando };
    },
    async moderando(id) { return moderaMock(id); },
    async ayuda(id) {
      const e = leer();
      const l = e.lives[id];
      const miembro = e.miembros.find((m) => m.live_id === id && m.usuario_id === YO) ?? null;
      return { miembro, live: l && miembro && !miembro.quitado_en ? { id, titulo: l.titulo, vendedor: l.vendedorNombre, estado: l.estado,
        playback: l.playbackUrl, poster: l.poster } : null, mensajes: miembro?.puede_chat && !miembro.quitado_en ? disponibles(e, id) : [] };
    },
    async ver(token) {
      const e = leer();
      const i = e.invitaciones.find((x) => x.token === token);
      return i ? { ok: true, ...publica(e, i) } : falloModeracion('INVITACION_NO_ENCONTRADA');
    },
    async aceptar(clave) {
      const e = leer();
      const i = e.invitaciones.find((x) => 'token' in clave ? x.token === clave.token : x.id === clave.id && x.destinatario_id === YO);
      if (!i) return falloModeracion('INVITACION_NO_ENCONTRADA');
      if (errorEstado[i.estado]) return falloModeracion(errorEstado[i.estado] ?? undefined);
      if (i.token === CASOS_INVITACION_MOCK.verificar) return falloModeracion('NO_VERIFICADO');
      if (i.token === CASOS_INVITACION_MOCK.vendedor) return falloModeracion('MODERADOR_ES_VENDEDOR');
      const m = e.miembros.find((x) => x.live_id === i.live_id && x.usuario_id === YO);
      if (m && !m.quitado_en) return falloModeracion('MODERADOR_YA_ACTIVO');
      if (m?.quitado_en && i.created_at <= m.quitado_en) return falloModeracion('INVITACION_ANTERIOR_A_BAJA');
      if (i.token === CASOS_INVITACION_MOCK.reserva || reservaAbierta(i.live_id)) return falloModeracion('MODERADOR_CON_RESERVA');
      const fila = { id: m?.id ?? crypto.randomUUID(), live_id: i.live_id, usuario_id: YO, alta_en: ahora(), quitado_en: null,
        puede_chat: i.puede_chat, puede_productos: i.puede_productos, puede_vendido: i.puede_vendido };
      if (m) Object.assign(m, fila); else e.miembros.push(fila);
      resolver(i, 'aceptada');
      e.invitaciones.filter((x) => x.live_id === i.live_id && x.destinatario_id === YO && x.estado === 'pendiente').forEach((x) => resolver(x, 'anulada'));
      seguir(e, i.live_id, YO, 'moderador_alta', YO, i.id);
      return { ok: true, live_id: i.live_id };
    },
    async rechazar(id) {
      const e = leer();
      const i = e.invitaciones.find((x) => x.id === id && x.destinatario_id === YO);
      if (!i) return falloModeracion('INVITACION_NO_ENCONTRADA');
      if (errorEstado[i.estado]) return falloModeracion(errorEstado[i.estado] ?? undefined);
      resolver(i, 'rechazada');
      seguir(e, i.live_id, YO, 'invitacion_rechazada', YO, id);
      return ok;
    },
    async gestionar(id, a) {
      const e = leer();
      if (!esVendedor || !e.lives[id]) return falloModeracion('LIVE_NO_ENCONTRADO');
      if (e.lives[id].estado === 'finalizado') return falloModeracion('ESTADO_LIVE');
      if ('permisos' in a && a.permisos && !nombresPermisos(a.permisos).length) return falloModeracion('PERMISOS_REQUERIDOS');
      if (a.tipo === 'crear' || a.tipo === 'volver' || a.tipo === 'usuario') {
        const nota = a.tipo === 'crear' ? a.nota : '';
        const usuario = a.tipo === 'usuario' ? limpiarUsuario(a.nombreUsuario) : null;
        if (usuario !== null && !Object.hasOwn(USUARIOS_MOCK, usuario)) return falloModeracion('USUARIO_NO_ENCONTRADO');
        const destino = usuario !== null ? USUARIOS_MOCK[usuario] : a.tipo === 'volver' ? a.usuario : null;
        if (destino === VENDEDOR) return falloModeracion('MODERADOR_ES_VENDEDOR');
        const previo = previos.find((p) => p.usuario_id === destino);
        if (a.tipo === 'volver' && !previo) return falloModeracion('MODERADOR_SIN_HISTORIAL');
        if (destino && miembroActivo(e, id, destino)) return falloModeracion('MODERADOR_YA_ACTIVO');
        if (destino && e.invitaciones.some((i) => i.live_id === id && i.destinatario_id === destino && i.estado === 'pendiente'))
          return falloModeracion('INVITACION_YA_PENDIENTE');
        if (usuario !== null && e.invitaciones.some((i) => i.live_id === id && i.destinatario_id === destino && i.estado === 'rechazada'))
          return falloModeracion('MODERADOR_RECHAZO');
        if ([...nota].length > 60) return falloModeracion('NOTA_INVALIDA');
        const permisos = a.permisos ?? { ...SIN_PERMISOS, puede_chat: previo?.puede_chat ?? false, puede_productos: previo?.puede_productos ?? false };
        if (!nombresPermisos(permisos).length) return falloModeracion('PERMISOS_REQUERIDOS');
        const token = destino ? null : crypto.randomUUID().replaceAll('-', '');
        const i = nuevaInvitacion(id, permisos, destino, token, nota.trim() || null);
        e.invitaciones.unshift(i);
        seguir(e, id, VENDEDOR, 'invitacion_creada', destino, i.id);
        return { ok: true, token: token ?? undefined };
      }
      if (a.tipo === 'anular' || a.tipo === 'permisos_invitacion') {
        const i = e.invitaciones.find((x) => x.id === a.id && x.live_id === id);
        if (!i || (a.tipo === 'permisos_invitacion' && !i.destinatario_id)) return falloModeracion('INVITACION_NO_ENCONTRADA');
        if (errorEstado[i.estado]) return falloModeracion(errorEstado[i.estado] ?? undefined);
        if (a.tipo === 'anular') resolver(i, 'anulada'); else Object.assign(i, a.permisos);
        seguir(e, id, VENDEDOR, a.tipo === 'anular' ? 'invitacion_anulada' : 'invitacion_permisos', i.destinatario_id, i.id);
      } else {
        const m = miembroActivo(e, id, a.usuario);
        if (!m) return falloModeracion('MODERADOR_NO_ENCONTRADO');
        if (a.tipo === 'quitar') m.quitado_en = ahora(); else Object.assign(m, a.permisos);
        seguir(e, id, VENDEDOR, a.tipo === 'quitar' ? 'moderador_baja' : 'moderador_permisos', a.usuario);
      }
      return ok;
    },
    async salir(id) {
      const e = leer();
      const m = miembroActivo(e, id, YO);
      if (!m) return falloModeracion('MODERADOR_NO_ENCONTRADO');
      m.quitado_en = ahora();
      seguir(e, id, YO, 'moderador_salida', YO);
      return ok;
    },
    async enviar(id, texto) {
      const e = leer();
      const limpio = texto.trim();
      if (e.lives[id]?.estado !== 'en_vivo') return falloModeracion('LIVE_NO_ACTIVO');
      if (!miembroActivo(e, id, YO)?.puede_chat) return falloModeracion('MODERADOR_NO_ENCONTRADO');
      if (!limpio || [...limpio].length > 200) return falloModeracion('MENSAJE_INVALIDO');
      const chat = (e.chat[id] ??= []);
      if (chat.filter((m) => Date.now() - Date.parse(m.creadoEn) < 10_000).length >= 5) return falloModeracion('LIMITE_MENSAJES');
      chat.push({ id: crypto.randomUUID(), esVendedor: false, esModerador: true, autorNombre: NOMBRES[YO], texto: limpio, creadoEn: ahora() });
      guardar(e, id);
      return ok;
    },
    async ocultar(id, mensajeId) {
      const e = leer();
      const m = disponibles(e, id).find((x) => x.id === mensajeId);
      if (!m || !miembroActivo(e, id, YO)?.puede_chat) return falloModeracion('MENSAJE_NO_ENCONTRADO');
      if (m.esVendedor) return falloModeracion('MENSAJE_DEL_VENDEDOR');
      (e.ocultos[id] ??= []).push(mensajeId);
      seguir(e, id, YO, 'mensaje_ocultado');
      return ok;
    },
    suscribir: (id, _alcance, fn) => observarModeracionMock(id, fn),
  };
}
