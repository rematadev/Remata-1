import { buscarEnLives } from '@/lib/lives/buscar/mock';
import { crearLivesMock } from '@/lib/mocks/lives';
import type { Origen, Pago, ProveedorPagos } from '@/lib/pagos/types';
import { agruparProductosLive } from './lista-productos';
import type { EventosLive, FuenteLives, Live, Mensaje, ProductoLive, Reserva, Respuesta } from './types';

export type AlmacenMock = Pick<Storage, 'getItem' | 'setItem'>;

type Estado = {
  lives: Live[];
  mensajes: Record<string, Mensaje[]>;
  reservas: Reserva[];
  subastasTerminadas: string[];
  productosQuitados?: string[];
  pagos?: Pago[];
};

/** `vence` y `tarde` acortan el plazo para ver los momentos 4 y 5 sin esperar. */
export type EscenarioPagos = 'qr' | 'falla' | 'vence' | 'tarde';
const PLAZO_CORTO_MS = 20_000;

const ALMACEN_ID = 'remata.lives.mock.v2';
const PLAZO_MS = 15 * 60 * 1000;
const PAUSA_SIGUIENTE_MS = 5000;

const fallo = (codigo: string, error: string, precio?: number): Respuesta => ({ ok: false, codigo, error, precio });

export function crearFuenteMock({
  almacen,
  ahora = () => Date.now(),
  confirmarEnMs = 4000,
  moderacion,
  pagos: escenario,
}: { pagos?: EscenarioPagos; almacen?: AlmacenMock; ahora?: () => number; confirmarEnMs?: number; moderacion?: {
  modera(id: string): boolean; mensajes(id: string): Mensaje[]; lives(): Live[]; observar(id: string, cambiar: () => void): () => void;
  ocultos(id: string): string[]; guardarMensaje(id: string, mensaje: Mensaje): void;
} } = {}) {
  const guardado = almacen?.getItem(ALMACEN_ID);
  const estado: Estado = guardado
    ? (JSON.parse(guardado) as Estado)
    : { ...crearLivesMock(ahora()), reservas: [], subastasTerminadas: [] };
  // Conserva las reservas de sesiones de muestra guardadas antes de que hubiera lista.
  for (const live of estado.lives) {
    live.productos.forEach((p, i) => {
      if (p.orden !== undefined) return;
      p.orden = i + 1;
      p.descripcion = '';
      p.salioEn = new Date(ahora()).toISOString();
    });
  }
  const quitados = (estado.productosQuitados ??= []);
  const oyentes = new Set<{ liveId: string; eventos: EventosLive }>();
  const oyentesReservas = new Set<() => void>();
  let secuencia = 0;

  const guardar = () => almacen?.setItem(ALMACEN_ID, JSON.stringify(estado));
  const copia = <T>(valor: T): T => structuredClone(valor);
  const buscarItem = (id: string) => estado.lives.flatMap((l) => l.productos).find((p) => p.id === id);
  const buscarLive = (id: string) => estado.lives.find((l) => l.id === id) ?? moderacion?.lives().find((l) => l.id === id);
  const avisar = (liveId: string, fn: (e: EventosLive) => void) =>
    oyentes.forEach((o) => o.liveId === liveId && fn(o.eventos));

  function cambiarItem(item: ProductoLive, cambios: Partial<ProductoLive>) {
    Object.assign(item, cambios);
    guardar();
    const { id, precio, estado: est, venceEn, compradorNombre, orden, salioEn } = item;
    avisar(item.liveId, (e) => e.onProducto({ id, precio, estado: est, venceEn, compradorNombre, orden, salioEn }));
  }

  function cambiarLive(live: Live, cambios: Partial<Live>) {
    Object.assign(live, cambios);
    guardar();
    const { estado: est, productoMostradoId, mensajesOcultos, playbackUrl } = live;
    avisar(live.id, (e) => e.onLive(copia({ estado: est, productoMostradoId, mensajesOcultos, playbackUrl })));
  }

  function mostrarProducto(live: Live, item: ProductoLive | null) {
    if (item && !item.salioEn) cambiarItem(item, { salioEn: new Date(ahora()).toISOString() });
    cambiarLive(live, { productoMostradoId: item?.id ?? null, poster: item?.foto ?? null });
  }

  function programarSiguiente(live: Live, reserva: Reserva) {
    if (live.estado !== 'en_vivo' || live.productoMostradoId !== reserva.liveProductoId) return;
    const demora = Date.parse(reserva.venceEn) - PLAZO_MS + PAUSA_SIGUIENTE_MS - ahora();
    setTimeout(() => {
      if (live.estado !== 'en_vivo' || live.productoMostradoId !== reserva.liveProductoId) return;
      if (reserva.estado !== 'abierta' && reserva.estado !== 'pagada') return;
      const siguiente = agruparProductosLive(live).siguientes.find((p) => p.estado === 'disponible' && !p.noDisponible);
      mostrarProducto(live, siguiente ?? null);
    }, Math.max(0, demora));
  }

  function reencolar(live: Live | undefined, item: ProductoLive) {
    if (!live || live.estado === 'finalizado' || live.productoMostradoId === item.id) return {};
    return { salioEn: null, orden: Math.max(...live.productos.map((p) => p.orden ?? 0)) + 1 };
  }

  const cobros = (estado.pagos ??= []);
  const oyentesPagos = new Set<() => void>();
  let fallar = escenario === 'falla';
  const avisarPagos = () => {
    guardar();
    oyentesPagos.forEach((fn) => fn());
  };

  function resolver(reserva: Reserva, est: Reserva['estado']) {
    reserva.estado = est;
    for (const p of cobros) {
      if (p.reservaId === reserva.id && p.estado === 'pendiente') p.estado = est === 'vencida' ? 'vencido' : 'anulado';
    }
    avisarPagos();
    if (escenario === 'tarde' && est === 'vencida') {
      setTimeout(() => {
        const pago = cobros.find((p) => p.reservaId === reserva.id);
        if (!pago) return;
        venderAOtro(reserva.liveProductoId);
        acreditar(pago.id);
      }, 3000);
    }
    const item = buscarItem(reserva.liveProductoId);
    if (item) {
      cambiarItem(item, est === 'pagada' ? { estado: 'vendido', venceEn: null } : {
        estado: 'disponible', venceEn: null, compradorNombre: null, ...reencolar(buscarLive(item.liveId), item),
      });
    }
    guardar();
    oyentesReservas.forEach((fn) => fn());
  }

  function venderAOtro(liveProductoId: string) {
    const item = buscarItem(liveProductoId);
    if (item) cambiarItem(item, { estado: 'vendido', venceEn: null, compradorNombre: 'Otra persona' });
  }

  function acreditar(pagoId: string) {
    const pago = cobros.find((p) => p.id === pagoId);
    const reserva = estado.reservas.find((r) => r.id === pago?.reservaId);
    if (!pago || !reserva || ['pagado', 'a_devolver', 'devuelto'].includes(pago.estado)) return;
    const vende = reserva.estado === 'abierta' || (reserva.estado !== 'pagada' &&
      buscarItem(reserva.liveProductoId)?.estado === 'disponible' &&
      !estado.reservas.some((r) => r.liveProductoId === reserva.liveProductoId && ['abierta', 'pagada'].includes(r.estado)));
    pago.estado = vende ? 'pagado' : 'a_devolver';
    pago.pagadoEn = new Date(ahora()).toISOString();
    if (vende) resolver(reserva, 'pagada');
    else avisarPagos();
  }

  function confirmarPago(liveProductoId: string) {
    const reserva = estado.reservas.find((r) => r.liveProductoId === liveProductoId && r.estado === 'abierta');
    if (reserva) resolver(reserva, 'pagada');
  }

  function programarConfirmacion(reserva: Reserva) {
    setTimeout(() => {
      if (reserva.estado === 'abierta' && Date.parse(reserva.venceEn) > ahora()) confirmarPago(reserva.liveProductoId);
    }, confirmarEnMs);
  }

  for (const reserva of estado.reservas) {
    if (reserva.estado === 'abierta' && reserva.pagoReportadoEn) programarConfirmacion(reserva);
    const live = buscarLive(reserva.liveId);
    if (live && (reserva.estado === 'abierta' || reserva.estado === 'pagada')) programarSiguiente(live, reserva);
  }

  function reservaAbierta(id: string): Reserva | Respuesta {
    const reserva = estado.reservas.find((r) => r.id === id);
    if (!reserva) return fallo('RESERVA_NO_ENCONTRADA', 'Reserva no encontrada.');
    if (reserva.estado === 'abierta' && Date.parse(reserva.venceEn) <= ahora()) resolver(reserva, 'vencida');
    if (reserva.estado === 'vencida') return fallo('RESERVA_VENCIDA', 'La reserva venció.');
    if (reserva.estado !== 'abierta') return fallo('RESERVA_CERRADA', 'La reserva ya está cerrada.');
    return reserva;
  }

  function vencerAhora() {
    estado.reservas
      .filter((r) => r.estado === 'abierta' && Date.parse(r.venceEn) <= ahora())
      .forEach((r) => resolver(r, 'vencida'));
    for (const item of estado.lives.flatMap((l) => l.productos)) {
      if (item.estado === 'reservado' && item.venceEn && Date.parse(item.venceEn) <= ahora()) {
        cambiarItem(item, { estado: 'disponible', venceEn: null, compradorNombre: null, ...reencolar(buscarLive(item.liveId), item) });
      }
    }
  }

  function recibirMensaje(liveId: string, texto: string, autorNombre: string) {
    secuencia += 1;
    const mensaje: Mensaje = {
      id: `mensaje-${ahora()}-${secuencia}`, esVendedor: false, autorNombre, texto, creadoEn: new Date(ahora()).toISOString(),
    };
    (estado.mensajes[liveId] ??= []).push(mensaje);
    guardar();
    moderacion?.guardarMensaje(liveId, mensaje);
    avisar(liveId, (e) => e.onMensaje(copia(mensaje)));
    return mensaje.id;
  }

  const fuente: FuenteLives = {
    async listar(primeroId) {
      const alAire = [...estado.lives, ...(moderacion?.lives() ?? [])].filter((l) => l.estado === 'en_vivo');
      const pedido = primeroId ? buscarLive(primeroId) : undefined;
      return copia(pedido ? [pedido, ...alAire.filter((l) => l.id !== pedido.id)] : alAire);
    },
    async alAire() {
      return [...estado.lives, ...(moderacion?.lives() ?? [])].filter((l) => l.estado === 'en_vivo').map((l) => l.id);
    },
    async buscar(texto) {
      return buscarEnLives([...estado.lives, ...(moderacion?.lives() ?? [])], texto);
    },
    suscribirAlAire() {
      return () => {};
    },
    async obtener(liveId) {
      return copia(buscarLive(liveId) ?? null);
    },
    async mensajes(liveId) {
      const ocultos = new Set([...(buscarLive(liveId)?.mensajesOcultos ?? []), ...(moderacion?.ocultos(liveId) ?? [])]);
      const extra = moderacion?.mensajes(liveId) ?? [];
      const ids = new Set(extra.map((m) => m.id));
      return copia([...(estado.mensajes[liveId] ?? []).filter((m) => !ids.has(m.id)), ...extra].filter((m) => !ocultos.has(m.id)).sort((a, b) => a.creadoEn.localeCompare(b.creadoEn)));
    },
    async habilitada() {
      return true;
    },
    async reservas() {
      return copia([...estado.reservas].reverse());
    },
    suscribirLive(liveId, eventos) {
      const oyente = { liveId, eventos };
      oyentes.add(oyente);
      queueMicrotask(() => oyentes.has(oyente) && eventos.onSincronizar());
      const dejar = moderacion?.observar(liveId, eventos.onSincronizar);
      return () => { dejar?.(); oyentes.delete(oyente); };
    },
    suscribirReservas(alCambiar) {
      oyentesReservas.add(alCambiar);
      return () => void oyentesReservas.delete(alCambiar);
    },
    async reservar(liveProductoId, precioVisto) {
      const paraAyudar = [...estado.lives, ...(moderacion?.lives() ?? [])].find((l) => l.productos.some((p) => p.id === liveProductoId));
      if (paraAyudar && moderacion?.modera(paraAyudar.id)) return fallo('MODERADOR_NO_PUEDE_COMPRAR', 'No podés reservar productos mientras ayudás en este live.');
      vencerAhora();
      if (quitados.includes(liveProductoId)) return fallo('PRODUCTO_QUITADO', 'Este producto ya no está en el live.');
      const item = buscarItem(liveProductoId);
      const live = item && buscarLive(item.liveId);
      if (!item || !live) return fallo('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
      if (live.estado !== 'en_vivo') return fallo('LIVE_NO_ACTIVO', 'El live no está al aire.');
      if (!item.salioEn) return fallo('PRODUCTO_PROXIMAMENTE', 'Este producto todavía no salió. Esperá a que aparezca en el live.');
      if (item.estado === 'vendido') return fallo('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
      if (item.estado === 'reservado') return fallo('PRODUCTO_RESERVADO', 'Otra persona lo reservó primero.');
      if (estado.reservas.some((r) => r.liveProductoId === item.id && !r.puedeVolver && ['vencida', 'liberada'].includes(r.estado))) {
        return fallo('RESERVA_VENCIDA_PREVIA', 'No podés volver a reservar este producto en este live.');
      }
      if (precioVisto !== item.precio) return fallo('PRECIO_CAMBIO', 'El precio cambió. Revisá el nuevo precio.', item.precio);
      if (estado.subastasTerminadas.includes(item.id)) {
        return fallo('SUBASTA_TERMINADA', 'La subasta de este producto ya terminó.');
      }
      const venceEn = new Date(ahora() + PLAZO_MS).toISOString();
      secuencia += 1;
      const reserva: Reserva = {
        id: `reserva-${ahora()}-${secuencia}`, liveId: live.id, liveProductoId: item.id, productoId: item.productoId,
        precio: item.precio, moneda: item.moneda, estado: 'abierta', venceEn, pagoReportadoEn: null,
        titulo: item.titulo, foto: item.foto, vendedorNombre: live.vendedorNombre,
      };
      estado.reservas.push(reserva);
      cambiarItem(item, { estado: 'reservado', venceEn, compradorNombre: 'Vos' });
      programarSiguiente(live, reserva);
      oyentesReservas.forEach((fn) => fn());
      return { ok: true, reservaId: reserva.id, venceEn };
    },
    async reportarPago(reservaId) {
      if (escenario) return fallo('PAGO_AUTOMATICO', 'El pago se confirma solo cuando entra.');
      const reserva = reservaAbierta(reservaId);
      if ('ok' in reserva) return reserva;
      reserva.pagoReportadoEn ??= new Date(ahora()).toISOString();
      guardar();
      programarConfirmacion(reserva);
      oyentesReservas.forEach((fn) => fn());
      return { ok: true };
    },
    async liberar(reservaId) {
      const reserva = reservaAbierta(reservaId);
      if ('ok' in reserva) return reserva;
      if (reserva.pagoReportadoEn) {
        return fallo('PAGO_YA_REPORTADO', 'Ya avisaste que pagaste: no podés liberar la reserva.');
      }
      resolver(reserva, 'liberada');
      return { ok: true };
    },
    async vencer() {
      vencerAhora();
    },
    async miSilencio() {
      return null;
    },
    async enviarMensaje(liveId, texto) {
      const live = buscarLive(liveId);
      if (live?.estado !== 'en_vivo') return fallo('LIVE_NO_ACTIVO', 'El live no está al aire.');
      return { ok: true, mensajeId: recibirMensaje(liveId, texto, 'Vos') };
    },
  };

  /** Lo que en producción hacen el vendedor y el servidor. */
  const simular = {
    recibirMensaje,
    confirmarPago,
    finalizar(liveId: string) {
      const live = buscarLive(liveId);
      if (live) cambiarLive(live, { estado: 'finalizado' });
    },
    ocultarMensaje(liveId: string, mensajeId: string) {
      const live = buscarLive(liveId);
      if (live) cambiarLive(live, { mensajesOcultos: [...live.mensajesOcultos, mensajeId] });
    },
    cambiarPrecio(liveProductoId: string, precio: number) {
      const item = buscarItem(liveProductoId);
      if (item) cambiarItem(item, { precio });
    },
    mostrarProducto(liveProductoId: string) {
      const item = buscarItem(liveProductoId);
      const live = item && buscarLive(item.liveId);
      if (live?.estado === 'en_vivo' && item) mostrarProducto(live, item);
    },
    quitarProducto(liveProductoId: string) {
      const item = buscarItem(liveProductoId);
      const live = item && buscarLive(item.liveId);
      if (!live || live.estado === 'finalizado' || item?.estado !== 'disponible') return;
      quitados.push(liveProductoId);
      live.productos = live.productos.filter((p) => p !== item);
      if (live.productoMostradoId === liveProductoId) mostrarProducto(live, null);
      else cambiarLive(live, {});
    },
    terminarSubasta(liveProductoId: string) {
      estado.subastasTerminadas.push(liveProductoId);
      guardar();
    },
  };

  const delOrigen = (p: Pago, origen: Origen) =>
    'reservaId' in origen ? p.reservaId === origen.reservaId : p.ordenId === origen.ordenId;

  const pagos: ProveedorPagos | undefined = escenario && {
    async activos() {
      return true;
    },
    async crear(origen) {
      if (fallar) {
        fallar = false;
        return { ok: false, codigo: null, error: 'El servicio de pagos no responde.' };
      }
      const reserva = 'reservaId' in origen ? reservaAbierta(origen.reservaId) : null;
      if (!reserva || 'ok' in reserva) return { ok: false, codigo: 'RESERVA_CERRADA', error: 'La reserva ya está cerrada.' };
      let pago = cobros.find((p) => p.reservaId === reserva.id && p.estado === 'pendiente');
      if (!pago) {
        const plazo = escenario === 'qr' || escenario === 'falla' ? PLAZO_MS : PLAZO_CORTO_MS;
        reserva.venceEn = new Date(ahora() + plazo).toISOString();
        const item = buscarItem(reserva.liveProductoId);
        if (item) cambiarItem(item, { venceEn: reserva.venceEn });
        secuencia += 1;
        pago = {
          id: `pago-${ahora()}-${secuencia}`, reservaId: reserva.id, ordenId: null, productoId: reserva.productoId,
          monto: reserva.precio, moneda: reserva.moneda, proveedor: 'simulado', estado: 'pendiente',
          venceEn: reserva.venceEn, pagadoEn: null,
        };
        cobros.push(pago);
        guardar();
        oyentesReservas.forEach((fn) => fn());
      }
      return {
        ok: true,
        cobro: {
          pagoId: pago.id, monto: pago.monto, moneda: pago.moneda,
          contenidoQr: `REMATA-SIMULADO:${pago.id}`, venceEn: pago.venceEn,
        },
      };
    },
    async listar(origen) {
      return copia(cobros.filter((p) => !origen || delOrigen(p, origen)).reverse());
    },
    async ordenDeReserva() {
      return null;
    },
    suscribir(alCambiar) {
      oyentesPagos.add(alCambiar);
      return () => void oyentesPagos.delete(alCambiar);
    },
    simulador: () => async (pagoId) => {
      acreditar(pagoId);
      return { ok: true };
    },
  };

  return { ...fuente, pagos, simular: { ...simular, acreditar, venderAOtro } };
}
