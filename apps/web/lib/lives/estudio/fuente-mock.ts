import type { EventosLive, FuenteEstudio, Live, Mensaje, ProductoCatalogo, ReservaVencida, ReservaVendedor, Resultado } from './types';

export type OpcionesMock = {
  almacen?: Pick<Storage, 'getItem' | 'setItem'>;
  /** Cuánto tarda el comprador simulado en reservar y en avisar el pago. 0 lo apaga. */
  demoraMs?: number;
};

const CLAVE = 'remata-estudio-muestra';
const PLAZO_MS = 15 * 60_000;

const CATALOGO: ProductoCatalogo[] = [
  ['sillon', 'Sillón tapizado azul', 650, 480],
  ['lampara', 'Lámpara de mesa', 120, null],
  ['mesa', 'Mesa de comedor', 900, 720],
  ['guitarra', 'Guitarra criolla', 420, null],
].map(([id, titulo, precio, puja]) => ({
  id: id as string,
  titulo: titulo as string,
  foto: null,
  detalle: 'Usado, buen estado',
  precioBase: precio as number,
  moneda: 'BOB',
  enSubasta: puja !== null,
  pujaMasAlta: puja as number | null,
}));

type Estado = { live: Live | null; reservas: ReservaVendedor[]; vendidos: string[]; mensajes: Mensaje[]; serie: number; vencidas?: ReservaVencida[]; creados?: ProductoCatalogo[] };

const no = (codigo: string, error: string): Resultado => ({ ok: false, codigo, error });
const copia = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

/** Solo para desarrollo sin Supabase. Persiste para poder recargar en medio de un live. */
export function crearFuenteEstudioMock({ almacen, demoraMs = 6000 }: OpcionesMock = {}): FuenteEstudio {
  const guardado = almacen?.getItem(CLAVE);
  const estado: Estado = guardado ? (JSON.parse(guardado) as Estado) : { live: null, reservas: [], vendidos: [], mensajes: [], serie: 0 };
  const oyentes = new Set<{ liveId: string; eventos: EventosLive }>();
  const oyentesReservas = new Set<() => void>();

  const guardar = () => almacen?.setItem(CLAVE, JSON.stringify(estado));
  const propio = (liveId: string) => (estado.live?.id === liveId ? estado.live : null);
  const item = (id: string) => estado.live?.productos.find((p) => p.id === id);
  const todos = () => [...(estado.creados ?? []), ...CATALOGO];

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
    if (producto) Object.assign(producto, { estado: resultado, venceEn: null });
    if (resultado === 'vendido' && producto) estado.vendidos.push(producto.productoId);
  }

  function vencerUna({ id, titulo, precio, moneda, pagoReportadoEn, compradorNombre, ...resto }: ReservaVendedor) {
    cerrar({ id, titulo, precio, moneda, pagoReportadoEn, compradorNombre, ...resto }, 'disponible');
    (estado.vencidas ??= []).unshift({ id, titulo, precio, moneda, compradorNombre, pagoReportado: pagoReportadoEn !== null });
  }

  const vencidas = () => estado.reservas.filter((r) => Date.parse(r.venceEn) <= Date.now());

  function simularCompra(liveProductoId: string) {
    if (!demoraMs) return;
    setTimeout(() => {
      const producto = item(liveProductoId);
      if (estado.live?.estado !== 'en_vivo' || producto?.estado !== 'disponible') return;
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
      setTimeout(() => {
        const vigente = estado.reservas.find((r) => r.id === reserva.id);
        if (!vigente) return;
        vigente.pagoReportadoEn = new Date().toISOString();
        avisar();
      }, demoraMs);
    }, demoraMs);
  }

  const fuente: FuenteEstudio = {
    async habilitada() {
      return true;
    },
    async liveAbierto() {
      return estado.live && estado.live.estado !== 'finalizado' ? copia(estado.live) : null;
    },
    async obtener(liveId) {
      return copia(propio(liveId));
    },
    async mensajes(liveId) {
      const ocultos = propio(liveId)?.mensajesOcultos ?? [];
      return copia(estado.mensajes.filter((m) => !ocultos.includes(m.id)));
    },
    suscribirLive(liveId, eventos) {
      const oyente = { liveId, eventos };
      oyentes.add(oyente);
      return () => void oyentes.delete(oyente);
    },
    async catalogo() {
      return copia(todos().filter((p) => !estado.vendidos.includes(p.id)));
    },
    async reservas() {
      return copia(estado.reservas);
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
      const id = `live-${++estado.serie}`;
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
    async agregarProducto(liveId, productoId, precio) {
      const live = propio(liveId);
      const producto = todos().find((p) => p.id === productoId);
      if (!live || !producto) return no('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
      if (live.productos.some((p) => p.productoId === productoId)) return no('PRODUCTO_REPETIDO', 'El producto ya está en este live.');
      if (producto.pujaMasAlta !== null && precio <= producto.pujaMasAlta) {
        return no('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
      }
      const id = `lp-${++estado.serie}`;
      live.productos.push({
        id,
        liveId,
        productoId,
        titulo: producto.titulo,
        foto: producto.foto,
        detalle: producto.detalle,
        precio,
        moneda: producto.moneda,
        estado: 'disponible',
        venceEn: null,
        compradorNombre: null,
        pujaMasAlta: producto.pujaMasAlta,
      });
      avisar();
      return { ok: true, id };
    },
    async actualizarPrecio(liveProductoId, precio) {
      const producto = item(liveProductoId);
      if (!producto) return no('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
      if (producto.estado !== 'disponible') return no('PRODUCTO_RESERVADO', 'No podés cambiar el precio mientras está reservado.');
      if (producto.pujaMasAlta !== null && precio <= producto.pujaMasAlta) {
        return no('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
      }
      producto.precio = precio;
      avisar();
      return { ok: true };
    },
    async mostrar(liveId, liveProductoId) {
      const live = propio(liveId);
      if (!live) return no('LIVE_NO_ENCONTRADO', 'Live no encontrado.');
      live.productoMostradoId = liveProductoId;
      avisar();
      if (liveProductoId && live.estado === 'en_vivo') simularCompra(liveProductoId);
      return { ok: true };
    },
    async prepararCanal() {
      return { ok: true, ingestEndpoint: 'mock.ingest.invalid', streamKey: 'clave-de-muestra' };
    },
    async iniciar(liveId) {
      const live = propio(liveId);
      if (live?.estado !== 'preparando') return no('ESTADO_LIVE', 'Este live ya se inició o finalizó.');
      live.estado = 'en_vivo';
      avisar();
      if (live.productoMostradoId) simularCompra(live.productoMostradoId);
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
      async crear({ liveId, solicitudId, titulo, precio }) {
        const live = propio(liveId);
        if (!live) return { ok: false, codigo: 'LIVE_NO_ENCONTRADO', error: 'Live no encontrado.' };
        if (!todos().some((p) => p.id === solicitudId)) {
          (estado.creados ??= []).unshift({
            id: solicitudId,
            titulo,
            foto: null,
            detalle: 'Usado, buen estado',
            precioBase: precio,
            moneda: 'BOB',
            enSubasta: false,
            pujaMasAlta: null,
          });
        }
        // Repetirlo responde PRODUCTO_REPETIDO y deja el que ya estaba.
        await fuente.agregarProducto(liveId, solicitudId, precio);
        const puesto = live.productos.find((p) => p.productoId === solicitudId)!;
        return { ok: true, productoId: solicitudId, liveProductoId: puesto.id };
      },
    },
  };
  return fuente;
}
