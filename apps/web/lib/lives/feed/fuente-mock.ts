import { crearLivesMock } from '@/lib/mocks/lives';
import type { EventosLive, FuenteLives, Live, Mensaje, ProductoLive, Reserva, Respuesta } from './types';

export type AlmacenMock = Pick<Storage, 'getItem' | 'setItem'>;

type Estado = {
  lives: Live[];
  mensajes: Record<string, Mensaje[]>;
  reservas: Reserva[];
  subastasTerminadas: string[];
};

const ALMACEN_ID = 'remata.lives.mock.v2';
const PLAZO_MS = 15 * 60 * 1000;

const fallo = (codigo: string, error: string, precio?: number): Respuesta => ({ ok: false, codigo, error, precio });

export function crearFuenteMock({
  almacen,
  ahora = () => Date.now(),
  confirmarEnMs = 4000,
}: { almacen?: AlmacenMock; ahora?: () => number; confirmarEnMs?: number } = {}) {
  const guardado = almacen?.getItem(ALMACEN_ID);
  const estado: Estado = guardado
    ? (JSON.parse(guardado) as Estado)
    : { ...crearLivesMock(ahora()), reservas: [], subastasTerminadas: [] };
  const oyentes = new Set<{ liveId: string; eventos: EventosLive }>();
  const oyentesReservas = new Set<() => void>();
  let secuencia = 0;

  const guardar = () => almacen?.setItem(ALMACEN_ID, JSON.stringify(estado));
  const copia = <T>(valor: T): T => structuredClone(valor);
  const buscarItem = (id: string) => estado.lives.flatMap((l) => l.productos).find((p) => p.id === id);
  const buscarLive = (id: string) => estado.lives.find((l) => l.id === id);
  const avisar = (liveId: string, fn: (e: EventosLive) => void) =>
    oyentes.forEach((o) => o.liveId === liveId && fn(o.eventos));

  function cambiarItem(item: ProductoLive, cambios: Partial<ProductoLive>) {
    Object.assign(item, cambios);
    guardar();
    const { id, precio, estado: est, venceEn, compradorNombre } = item;
    avisar(item.liveId, (e) => e.onProducto({ id, precio, estado: est, venceEn, compradorNombre }));
  }

  function cambiarLive(live: Live, cambios: Partial<Live>) {
    Object.assign(live, cambios);
    guardar();
    const { estado: est, productoMostradoId, mensajesOcultos, playbackUrl } = live;
    avisar(live.id, (e) => e.onLive(copia({ estado: est, productoMostradoId, mensajesOcultos, playbackUrl })));
  }

  function resolver(reserva: Reserva, est: Reserva['estado']) {
    reserva.estado = est;
    const item = buscarItem(reserva.liveProductoId);
    if (item) {
      cambiarItem(item, { estado: est === 'pagada' ? 'vendido' : 'disponible', venceEn: null });
    }
    guardar();
    oyentesReservas.forEach((fn) => fn());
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

  estado.reservas.filter((r) => r.estado === 'abierta' && r.pagoReportadoEn).forEach(programarConfirmacion);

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
        cambiarItem(item, { estado: 'disponible', venceEn: null, compradorNombre: null });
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
    avisar(liveId, (e) => e.onMensaje(copia(mensaje)));
    return mensaje.id;
  }

  const fuente: FuenteLives = {
    async listar(primeroId) {
      const alAire = estado.lives.filter((l) => l.estado === 'en_vivo');
      const pedido = primeroId ? buscarLive(primeroId) : undefined;
      return copia(pedido ? [pedido, ...alAire.filter((l) => l !== pedido)] : alAire);
    },
    async obtener(liveId) {
      return copia(buscarLive(liveId) ?? null);
    },
    async mensajes(liveId) {
      const ocultos = buscarLive(liveId)?.mensajesOcultos ?? [];
      return copia((estado.mensajes[liveId] ?? []).filter((m) => !ocultos.includes(m.id)));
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
      return () => void oyentes.delete(oyente);
    },
    suscribirReservas(alCambiar) {
      oyentesReservas.add(alCambiar);
      return () => void oyentesReservas.delete(alCambiar);
    },
    async reservar(liveProductoId, precioVisto) {
      vencerAhora();
      const item = buscarItem(liveProductoId);
      const live = item && buscarLive(item.liveId);
      if (!item || !live) return fallo('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
      if (live.estado !== 'en_vivo') return fallo('LIVE_NO_ACTIVO', 'El live no está al aire.');
      if (item.estado === 'vendido') return fallo('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
      if (item.estado === 'reservado') return fallo('PRODUCTO_RESERVADO', 'Otra persona lo reservó primero.');
      if (estado.reservas.some((r) => r.liveProductoId === item.id && ['vencida', 'liberada'].includes(r.estado))) {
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
      oyentesReservas.forEach((fn) => fn());
      return { ok: true, reservaId: reserva.id, venceEn };
    },
    async reportarPago(reservaId) {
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
    terminarSubasta(liveProductoId: string) {
      estado.subastasTerminadas.push(liveProductoId);
      guardar();
    },
  };

  return { ...fuente, simular };
}
