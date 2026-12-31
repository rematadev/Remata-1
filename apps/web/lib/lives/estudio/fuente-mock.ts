import { agregarTag, claveTag } from '../tags';
import { descripcionOpcionalLive } from '../carga-rapida/schema';
import { agruparProductosLive } from '../feed/lista-productos';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { EventosLive, FuenteEstudio, Live, Mensaje, ProductoCatalogo, ReservaVencida, ReservaVendedor, Resultado } from './types';

export type OpcionesMock = {
  almacen?: Pick<Storage, 'getItem' | 'setItem'>;
  semilla?: Live;
  /** Cuánto tarda el comprador simulado en reservar y en avisar el pago. 0 lo apaga. */
  demoraMs?: number;
  /** Muestra el cobro con QR activo. */
  conQr?: boolean;
  moderacion?: { guardar(live: Live, chat: Mensaje[]): void; mensajes(id: string): Mensaje[]; observar(id: string, cambiar: () => void): () => void };
};

const CLAVE = 'remata-estudio-muestra';
const PLAZO_MS = 15 * 60_000;

const CATALOGO: ProductoCatalogo[] = [
  ['sillon', 'Sillón tapizado azul', 650, 480, 'Muebles'],
  ['lampara', 'Lámpara de mesa', 120, null, 'Decoración e iluminación'],
  ['mesa', 'Mesa de comedor', 900, 720, 'Muebles'],
  ['guitarra', 'Guitarra criolla', 420, null, 'Instrumentos musicales'],
].map(([id, titulo, precio, puja, subcategoria]) => ({
  subcategoria: subcategoria as string,
  id: id as string,
  titulo: titulo as string,
  foto: null,
  detalle: 'Usado, buen estado',
  descripcion: 'Usado, en buen estado.',
  precioBase: precio as number,
  moneda: 'BOB',
  enSubasta: puja !== null,
  pujaMasAlta: puja as number | null,
}));

type Estado = { live: Live | null; reservas: ReservaVendedor[]; vendidos: string[]; mensajes: Mensaje[]; serie: number; vencidas?: ReservaVencida[]; creados?: ProductoCatalogo[]; quitados?: Live['productos']; descripciones?: Record<string, string>; solicitudes?: Record<string, string>; tags?: Record<string, string[]>; versionTags?: Record<string, number> };

const no = (codigo: string, error: string) => ({ ok: false as const, codigo, error });
const copia = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

/** Solo para desarrollo sin Supabase. Persiste para poder recargar en medio de un live. */
export function crearFuenteEstudioMock({ almacen, demoraMs = 6000, moderacion, semilla, conQr = false }: OpcionesMock = {}): FuenteEstudio {
  let guardado = almacen?.getItem(CLAVE);
  let estado: Estado = guardado ? (JSON.parse(guardado) as Estado) : { live: semilla ?? null, reservas: [], vendidos: [], mensajes: [], serie: 0 };
  if (!guardado && semilla) {
    estado.creados = semilla.productos.filter((p) => !CATALOGO.some((c) => c.id === p.productoId)).map((p) => ({
      id: p.productoId, titulo: p.titulo, foto: p.foto, detalle: p.detalle, descripcion: p.descripcion,
      precioBase: p.precio, moneda: p.moneda, enSubasta: p.pujaMasAlta !== null, pujaMasAlta: p.pujaMasAlta,
    }));
    estado.vendidos = semilla.productos.filter((p) => p.estado === 'vendido').map((p) => p.productoId);
  }
  // Las sesiones de muestra anteriores a la lista no guardaban estos campos.
  if (estado.live) {
    const live = estado.live;
    live.productos.forEach((p, i) => {
      p.orden ??= i + 1;
      p.descripcion ??= p.detalle;
      if (p.salioEn === undefined) p.salioEn = live.estado !== 'preparando' ? new Date().toISOString() : null;
    });
  }
  const oyentes = new Set<{ liveId: string; eventos: EventosLive }>();
  const oyentesReservas = new Set<() => void>();

  const guardar = () => {
    guardado = JSON.stringify(estado);
    almacen?.setItem(CLAVE, guardado);
    if (estado.live) moderacion?.guardar(estado.live, estado.mensajes);
  };
  if (estado.live) moderacion?.guardar(estado.live, estado.mensajes);
  const propio = (liveId: string) => (estado.live?.id === liveId ? estado.live : null);
  const item = (id: string) => estado.live?.productos.find((p) => p.id === id);
  const todos = () => [...(estado.creados ?? []), ...CATALOGO];

  const finLista = (live: Live) => Math.max(0, ...[...live.productos, ...(estado.quitados ?? [])].filter((p) => p.liveId === live.id).map((p) => p.orden)) + 1;
  const porOrden = (a: Live['productos'][number], b: Live['productos'][number]) => a.orden - b.orden || a.id.localeCompare(b.id);
  const vendible = (p: Live['productos'][number]) => p.estado === 'disponible' &&
    (p.pujaMasAlta === null || p.precio > p.pujaMasAlta);
  const sinLive = () => no('LIVE_NO_ENCONTRADO', 'Live no encontrado.');
  const sinProducto = () => no('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
  const finalizado = () => no('ESTADO_LIVE', 'Este live ya finalizó.');
  const quitado = () => no('PRODUCTO_QUITADO', 'Este producto ya no está en el live.');
  const precioRedondeado = (precio: number) => Math.round((precio + Number.EPSILON) * 100) / 100;

  function errorItem(id: string, reservado: string) {
    if (estado.live?.estado === 'finalizado') return finalizado();
    const p = item(id);
    if (!p) return estado.quitados?.some((q) => q.id === id && q.liveId === estado.live?.id) ? quitado() : sinProducto();
    if (p.estado === 'vendido' || estado.vendidos.includes(p.productoId)) return no('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
    if (p.estado === 'reservado') return no('PRODUCTO_RESERVADO', reservado);
    return null;
  }

  function errorPrecio(precio: number, puja: number | null, maximo = 9_999_999_999.99) {
    if (!Number.isFinite(precio) || precio < 1 || precio > maximo) return no('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
    return puja !== null && precio <= puja ? no('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.') : null;
  }

  function ponerEnPantalla(live: Live, producto?: Live['productos'][number]) {
    live.productoMostradoId = producto?.id ?? null;
    if (producto && live.estado === 'en_vivo') {
      producto.salioEn ??= new Date().toISOString();
      simularCompra(producto.id);
    }
    avisar();
  }

  function avisar() {
    guardar();
    const live = estado.live;
    if (!live) return;
    for (const { liveId, eventos } of oyentes) {
      if (liveId !== live.id) continue;
      eventos.onLive(copia(live));
      live.productos.forEach((p) => eventos.onProducto(copia(p)));
    }
    oyentesReservas.forEach((avisar) => avisar());
  }

  function cerrar(reserva: ReservaVendedor, resultado: 'disponible' | 'vendido') {
    estado.reservas = estado.reservas.filter((r) => r.id !== reserva.id);
    const producto = item(reserva.liveProductoId);
    if (producto) Object.assign(producto, { estado: resultado, venceEn: null, compradorNombre: null });
    const live = estado.live;
    if (producto && resultado === 'disponible' && live && live.estado !== 'finalizado' && live.productoMostradoId !== producto.id) {
      producto.orden = finLista(live);
      producto.salioEn = null;
    }
    if (resultado === 'vendido' && producto) estado.vendidos.push(producto.productoId);
  }

  function vencerUna({ id, titulo, precio, moneda, pagoReportadoEn, compradorNombre, ...resto }: ReservaVendedor) {
    cerrar({ id, titulo, precio, moneda, pagoReportadoEn, compradorNombre, ...resto }, 'disponible');
    (estado.vencidas ??= []).unshift({ id, titulo, precio, moneda, compradorNombre, pagoReportado: pagoReportadoEn !== null,
      liveId: resto.liveId, liveProductoId: resto.liveProductoId, estado: 'vencida', resueltaEn: new Date().toISOString() });
  }

  const vencidas = () => estado.reservas.filter((r) => Date.parse(r.venceEn) <= Date.now());

  function simularCompra(liveProductoId: string) {
    if (!demoraMs) return;
    setTimeout(() => {
      const producto = item(liveProductoId);
      if (estado.live?.estado !== 'en_vivo' || !producto?.salioEn || !vendible(producto) ||
        estado.vencidas?.some((r) => r.liveProductoId === liveProductoId && !r.puedeVolver)) return;
      const venceEn = new Date(Date.now() + PLAZO_MS).toISOString();
      const reserva: ReservaVendedor = {
        id: `reserva-${++estado.serie}`,
        liveId: producto.liveId,
        liveProductoId,
        precio: producto.precio,
        moneda: producto.moneda,
        venceEn,
        pagoReportadoEn: null,
        enSubasta: producto.pujaMasAlta !== null,
        titulo: producto.titulo,
        foto: producto.foto,
        compradorNombre: 'Rodrigo G.',
      };
      estado.reservas.push(reserva);
      Object.assign(producto, { estado: 'reservado', venceEn, compradorNombre: 'Rodrigo G.' });
      avisar();
      if (conQr) return;
      setTimeout(() => {
        const vigente = estado.reservas.find((r) => r.id === reserva.id);
        if (!vigente) return;
        vigente.pagoReportadoEn = new Date().toISOString();
        avisar();
      }, demoraMs);
    }, demoraMs);
  }

  function editar(id: string, precio: number, descripcion?: string): Resultado {
    const problema = errorItem(id, 'No podés cambiar el precio mientras está reservado.');
    if (problema) return problema;
    const producto = item(id)!;
    const valor = precioRedondeado(precio);
    const error = errorPrecio(valor, producto.pujaMasAlta);
    if (error) return error;
    producto.precio = valor;
    if (descripcion !== undefined) {
      producto.descripcion = descripcion;
      (estado.descripciones ??= {})[producto.productoId] = descripcion;
    }
    avisar();
    return { ok: true };
  }

  const fuente: FuenteEstudio = {
    async habilitada() {
      return true;
    },
    async pagosActivos() {
      return conQr;
    },
    async liveAbierto() {
      return estado.live && estado.live.estado !== 'finalizado' ? copia(estado.live) : null;
    },
    async obtener(liveId) {
      return copia(propio(liveId));
    },
    async mensajes(liveId) {
      if (moderacion) return moderacion.mensajes(liveId);
      const ocultos = propio(liveId)?.mensajesOcultos ?? [];
      return copia(estado.mensajes.filter((m) => !ocultos.includes(m.id)));
    },
    suscribirLive(liveId, eventos) {
      const oyente = { liveId, eventos };
      oyentes.add(oyente);
      const dejar = moderacion?.observar(liveId, () => {
        const nueva = almacen?.getItem(CLAVE);
        if (nueva && nueva !== guardado) {
          const otro = JSON.parse(nueva) as Estado;
          if (otro.live?.id === liveId) { estado = otro; guardado = nueva; }
        }
        eventos.onSincronizar();
      });
      return () => { dejar?.(); oyentes.delete(oyente); };
    },
    async catalogo() {
      return copia(todos().filter((p) => !estado.vendidos.includes(p.id)));
    },
    async reservas() {
      return copia(estado.reservas);
    },
    async sinRecompra(liveId) {
      return (estado.vencidas ?? []).filter((r) => r.liveId === liveId && !r.puedeVolver && item(r.liveProductoId ?? '')?.estado !== 'vendido')
        .map((r) => ({ id: r.id, titulo: r.titulo, compradorNombre: r.compradorNombre ?? 'Un comprador', estado: r.estado ?? 'vencida' }));
    },
    async permitirRecompra(id) {
      const reserva = estado.vencidas?.find((r) => r.id === id);
      if (!reserva) return no('RESERVA_NO_ENCONTRADA', 'Reserva no encontrada.');
      reserva.puedeVolver = true;
      avisar();
      return { ok: true };
    },
    async vencidas() {
      return copia(estado.vencidas ?? []);
    },
    suscribirReservas(alCambiar) {
      oyentesReservas.add(alCambiar);
      return () => void oyentesReservas.delete(alCambiar);
    },
    async crearLive(titulo) {
      if (estado.live && estado.live.estado !== 'finalizado') return no('LIVE_ABIERTO', 'Ya tenés un live sin finalizar.');
      const id = moderacion ? crypto.randomUUID() : `live-${++estado.serie}`;
      estado.live = {
        id,
        vendedorId: 'muestra',
        vendedorNombre: 'Vos',
        zona: null,
        titulo,
        estado: 'preparando',
        playbackUrl: null,
        poster: null,
        productoMostradoId: null,
        mensajesOcultos: [],
        productos: [],
      };
      estado.mensajes = [
        { id: 'm1', esVendedor: false, autorNombre: 'Carla M.', texto: '¿Entregás en el Plan 3000?', creadoEn: new Date().toISOString() },
      ];
      guardar();
      return { ok: true, id };
    },
    async tags(liveId) {
      return copia(estado.tags?.[liveId] ?? []);
    },
    async guardarTags(liveId, tags, version) {
      const live = propio(liveId);
      if (!live) return sinLive();
      if (live.estado === 'finalizado') return no('ESTADO_LIVE', 'Este live ya finalizó.');
      const actual = estado.versionTags?.[liveId] ?? 0;
      if (version !== undefined && version !== actual) {
        return { ...no('TAGS_DESACTUALIZADOS', 'Tus tags cambiaron mientras tanto. Volvé a guardarlos.'), version: actual };
      }
      let lista: string[] = [];
      for (const tag of tags) {
        if (lista.some((t) => claveTag(t) === claveTag(tag))) continue;
        const salida = agregarTag(lista, tag);
        if (!salida.ok) return no('TAGS_INVALIDOS', salida.error);
        lista = salida.tags;
      }
      (estado.tags ??= {})[liveId] = lista;
      (estado.versionTags ??= {})[liveId] = actual + 1;
      guardar();
      return { ok: true, tags: copia(lista), version: actual + 1 };
    },
    async agregarProducto(liveId, productoId, precio) {
      const live = propio(liveId);
      if (!live) return sinLive();
      if (live.estado === 'finalizado') return finalizado();
      const producto = todos().find((p) => p.id === productoId);
      if (!producto) return sinProducto();
      if (estado.vendidos.includes(productoId) || estado.live?.productos.some((p) => p.productoId === productoId && p.estado === 'reservado')) {
        return no('PRODUCTO_NO_DISPONIBLE', 'Este producto no está disponible para la venta.');
      }
      const valor = precioRedondeado(precio);
      const error = errorPrecio(valor, producto.pujaMasAlta);
      if (error) return error;
      if (live.productos.some((p) => p.productoId === productoId)) return no('PRODUCTO_REPETIDO', 'El producto ya está en este live.');
      const previo = estado.quitados?.find((p) => p.liveId === liveId && p.productoId === productoId);
      const id = previo?.id ?? `lp-${++estado.serie}`;
      const orden = finLista(live);
      if (previo) estado.quitados = estado.quitados?.filter((p) => p.id !== id);
      live.productos.push({
        id,
        liveId,
        productoId,
        titulo: producto.titulo,
        foto: producto.foto,
        detalle: producto.detalle,
        descripcion: estado.descripciones?.[productoId] ?? producto.descripcion ?? '',
        orden,
        salioEn: null,
        precio: valor,
        moneda: producto.moneda,
        estado: 'disponible',
        venceEn: null,
        compradorNombre: null,
        pujaMasAlta: producto.pujaMasAlta,
      });
      avisar();
      return { ok: true, id };
    },
    async actualizarPrecio(id, precio) {
      return editar(id, precio);
    },
    async editar(id, precio, descripcion) {
      const valida = descripcionOpcionalLive.safeParse(descripcion);
      if (!valida.success) return no('DESCRIPCION_INVALIDA', valida.error.issues[0].message);
      return editar(id, precio, valida.data ?? '');
    },
    async quitar(id) {
      const error = errorItem(id, 'No podés quitar un producto reservado.');
      if (error) return error;
      const live = estado.live!;
      (estado.quitados ??= []).push(item(id)!);
      live.productos = live.productos.filter((p) => p.id !== id);
      if (live.productoMostradoId === id) live.productoMostradoId = null;
      avisar();
      return { ok: true };
    },
    async reordenar(liveId, ids) {
      const live = propio(liveId);
      if (!live) return sinLive();
      if (live.estado === 'finalizado') return finalizado();
      const { siguientes } = agruparProductosLive(live);
      const porId = new Map(siguientes.map((p) => [p.id, p]));
      if (ids.length !== siguientes.length || new Set(ids).size !== siguientes.length || ids.some((id) => !porId.has(id))) {
        return no('LISTA_CAMBIO', 'La lista cambió. Actualizala y volvé a intentar.');
      }
      const posiciones = siguientes.map((p) => p.orden);
      ids.forEach((id, i) => { porId.get(id)!.orden = posiciones[i]; });
      avisar();
      return { ok: true };
    },
    async pasarSiguiente(liveId, desde) {
      const live = propio(liveId);
      if (!live) return sinLive();
      if (live.estado !== 'en_vivo') return no('LIVE_NO_ACTIVO', 'El live no está al aire.');
      if (desde === live.productoMostradoId) ponerEnPantalla(live, agruparProductosLive(live).siguientes.find(vendible));
      return { ok: true, id: live.productoMostradoId };
    },
    async mostrar(liveId, liveProductoId) {
      const live = propio(liveId);
      if (!live) return sinLive();
      if (live.estado === 'finalizado') return finalizado();
      if (live.productoMostradoId === liveProductoId) return { ok: true };
      if (liveProductoId) {
        const error = errorItem(liveProductoId, 'No podés mostrar un producto reservado.');
        if (error) return error;
      }
      ponerEnPantalla(live, liveProductoId ? item(liveProductoId) : undefined);
      return { ok: true };
    },
    async prepararCanal() {
      return { ok: true, ingestEndpoint: 'mock.ingest.invalid', streamKey: 'clave-de-muestra' };
    },
    async iniciar(liveId) {
      const live = propio(liveId);
      if (!live) return sinLive();
      if (live.estado !== 'preparando') return no('ESTADO_LIVE', 'Este live ya se inició o finalizó.');
      live.estado = 'en_vivo';
      ponerEnPantalla(live, [...live.productos].sort(porOrden).find(vendible));
      return { ok: true };
    },
    async finalizar(liveId) {
      const live = propio(liveId);
      if (!live) return no('LIVE_NO_ENCONTRADO', 'Live no encontrado.');
      live.estado = 'finalizado';
      avisar();
      return { ok: true };
    },
    async confirmarPago(reservaId) {
      if (conQr) return no('PAGO_AUTOMATICO', 'El pago se confirma solo cuando entra.');
      const reserva = estado.reservas.find((r) => r.id === reservaId);
      if (!reserva) return no('RESERVA_CERRADA', 'La reserva ya está cerrada.');
      if (vencidas().includes(reserva)) {
        vencerUna(reserva);
        avisar();
        return no('RESERVA_VENCIDA', 'La reserva venció.');
      }
      cerrar(reserva, 'vendido');
      avisar();
      return { ok: true };
    },
    async enviarMensaje(liveId, texto) {
      if (propio(liveId)?.estado !== 'en_vivo') return { ok: false, codigo: 'LIVE_NO_ACTIVO', error: 'El live no está al aire.' };
      estado.mensajes.push({ id: `m-${++estado.serie}`, esVendedor: true, autorNombre: 'Vos', texto, creadoEn: new Date().toISOString() });
      avisar();
      return { ok: true };
    },
    async ocultarMensaje(mensajeId) {
      estado.live?.mensajesOcultos.push(mensajeId);
      avisar();
      return { ok: true };
    },
    async vencer() {
      const lista = vencidas();
      if (!lista.length) return;
      lista.forEach(vencerUna);
      avisar();
    },
    serviciosCarga: {
      async subir() {
        return { ok: true };
      },
      async crear({ liveId, solicitudId, titulo, precio, descripcion, condicion, fotoRuta }) {
        const live = propio(liveId);
        if (!live) return sinLive();
        const valor = precioRedondeado(precio);
        const error = errorPrecio(valor, null, 999_999);
        if (error) return error;
        const valida = descripcionOpcionalLive.safeParse(descripcion);
        if (!valida.success) return no('DESCRIPCION_INVALIDA', valida.error.issues[0].message);
        const texto = valida.data ?? '';
        const firma = JSON.stringify([liveId, titulo.trim(), valor, texto, condicion, fotoRuta]);
        if (todos().some((p) => p.id === solicitudId)) {
          const puesto = [...live.productos, ...(estado.quitados ?? [])].find((p) => p.liveId === liveId && p.productoId === solicitudId);
          return puesto && estado.solicitudes?.[solicitudId] === firma
            ? { ok: true, productoId: solicitudId, liveProductoId: puesto.id }
            : no('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
        }
        if (live.estado === 'finalizado') return finalizado();
        (estado.solicitudes ??= {})[solicitudId] = firma;
        (estado.creados ??= []).unshift({
          id: solicitudId, titulo: titulo.trim(), foto: null, detalle: CONDICION_LABELS[condicion], descripcion: texto,
          precioBase: valor, moneda: 'BOB', enSubasta: false, pujaMasAlta: null,
        });
        const alta = await fuente.agregarProducto(liveId, solicitudId, valor);
        if (!alta.ok) return no(alta.codigo ?? 'ERROR', alta.error);
        return { ok: true, productoId: solicitudId, liveProductoId: alta.id! };
      },
    },
  };
  return fuente;
}
