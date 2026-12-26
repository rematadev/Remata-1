import { simuladorDe } from './simulado';
import type { Origen, Pago, ProveedorPagos, RespuestaCobro } from './types';

type Resultado = { data: unknown; error: { message: string } | null };
type Consulta = PromiseLike<Resultado> & {
  select(columnas: string): Consulta;
  eq(columna: string, valor: unknown): Consulta;
  in(columna: string, valores: unknown[]): Consulta;
  order(columna: string, opciones?: { ascending: boolean }): Consulta;
  limit(maximo: number): Consulta;
};
type Canal = {
  on(tipo: 'postgres_changes', filtro: { event: string; schema: string; table: string; filter?: string }, fn: () => void): Canal;
  subscribe(fn?: (estado: string) => void): Canal;
};

export type ClientePagos = {
  from(tabla: string): Consulta;
  rpc(funcion: string, args?: Record<string, unknown>): PromiseLike<Resultado>;
  channel(nombre: string): Canal;
  removeChannel(canal: Canal): unknown;
  realtime: { setAuth(token?: string): Promise<void> };
};

// contenido_qr y referencia no son legibles: con select('*') la consulta falla.
export const COLUMNAS_PAGO =
  'id, live_reserva_id, orden_id, producto_id, monto, moneda, proveedor, estado, vence_en, pagado_en';
const SIN_RESPUESTA = 'No pudimos hablar con el servicio de pagos.';

export type FilaPago = {
  id: string; live_reserva_id: string | null; orden_id: string | null; producto_id: string; monto: number | string;
  moneda: string; proveedor: string; estado: Pago['estado']; vence_en: string; pagado_en: string | null;
};

const aPago = (f: FilaPago): Pago => ({
  id: f.id, reservaId: f.live_reserva_id, ordenId: f.orden_id, productoId: f.producto_id, monto: Number(f.monto),
  moneda: f.moneda, proveedor: f.proveedor, estado: f.estado, venceEn: f.vence_en, pagadoEn: f.pagado_en,
});

type OrigenFila = Pick<FilaPago, 'orden_id' | 'live_reserva_id'>;

/** Dice qué pagos son de compras concretadas que Remata decidió devolver. */
export async function comprasDevueltas(cliente: Pick<ClientePagos, 'from'>, pagos: OrigenFila[]): Promise<(p: OrigenFila) => boolean> {
  const leer = async <T>(consulta: Consulta) => {
    const { data, error } = await consulta;
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  };
  const reservas = pagos.flatMap((p) => p.live_reserva_id ?? []);
  // El pago de un live no guarda la orden: se llega por la reserva. Uno tardío no tiene orden.
  const ordenes = reservas.length
    ? await leer<{ id: string; live_reserva_id: string }>(
        cliente.from('ordenes').select('id, live_reserva_id').in('live_reserva_id', reservas))
    : [];
  const porReserva = new Map(ordenes.map((o) => [o.live_reserva_id, o.id]));
  const ordenDe = (p: OrigenFila) => p.orden_id ?? porReserva.get(p.live_reserva_id ?? '') ?? '';
  const ids = pagos.map(ordenDe).filter(Boolean);
  const devueltas = ids.length
    ? await leer<{ orden_id: string }>(
        cliente.from('resoluciones').select('orden_id').eq('decision', 'devolver_comprador').in('orden_id', ids))
    : [];
  const resueltas = new Set(devueltas.map((d) => d.orden_id));
  return (p) => resueltas.has(ordenDe(p));
}

export function crearPagosBase(cliente: ClientePagos, userId: string): ProveedorPagos {
  let canales = 0;
  const rpc = (funcion: string, args?: Record<string, unknown>) => cliente.rpc(funcion, args);

  async function leer<T>(consulta: Consulta): Promise<T[]> {
    const { data, error } = await consulta;
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  }

  return {
    async activos() {
      const { data, error } = await rpc('pagos_activos');
      if (error) console.error('pagos_activos falló', error.message);
      return data === true;
    },
    async crear(origen: Origen): Promise<RespuestaCobro> {
      const [funcion, args] = 'reservaId' in origen
        ? ['crear_pago_reserva', { p_reserva_id: origen.reservaId }]
        : ['crear_pago_orden', { p_orden_id: origen.ordenId }];
      const { data, error } = await rpc(funcion as string, args as Record<string, unknown>);
      const r = data as Record<string, unknown> | null;
      if (!error && r?.ok === true) {
        return {
          ok: true,
          cobro: {
            pagoId: String(r.pago_id), monto: Number(r.monto), moneda: String(r.moneda),
            contenidoQr: String(r.contenido_qr), venceEn: String(r.vence_en),
          },
        };
      }
      console.error(`${funcion} falló`, error?.message ?? r?.codigo);
      return {
        ok: false,
        codigo: typeof r?.codigo === 'string' ? r.codigo : null,
        error: typeof r?.error === 'string' ? r.error : SIN_RESPUESTA,
      };
    },
    async listar(origen) {
      let consulta = cliente.from('pagos').select(COLUMNAS_PAGO).eq('comprador_id', userId);
      if (origen) {
        consulta = 'reservaId' in origen
          ? consulta.eq('live_reserva_id', origen.reservaId)
          : consulta.eq('orden_id', origen.ordenId);
      }
      const filas = await leer<FilaPago>(consulta.order('created_at', { ascending: false }).limit(20));
      const esDevuelta = await comprasDevueltas(cliente, filas.filter((f) => f.estado === 'a_devolver' || f.estado === 'devuelto'));
      return filas.map((f) => (esDevuelta(f) ? { ...aPago(f), compraDevuelta: true } : aPago(f)));
    },
    async ordenDeReserva(reservaId) {
      const [orden] = await leer<{ id: string }>(cliente.from('ordenes').select('id').eq('live_reserva_id', reservaId).limit(1));
      return orden?.id ?? null;
    },
    suscribir(alCambiar) {
      let canal: Canal | null = null;
      let cerrado = false;
      const nombre = `pagos-${(canales += 1)}-${Math.random().toString(36).slice(2, 8)}`;
      // Sin autenticar Realtime antes, el filtro por comprador no recibe nada.
      void cliente.realtime
        .setAuth()
        .catch((error: unknown) => console.error('pagos: no se pudo autenticar Realtime', error))
        .then(() => {
          if (cerrado) return;
          canal = cliente
            .channel(nombre)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'pagos', filter: `comprador_id=eq.${userId}` }, alCambiar)
            .subscribe((estado) => {
              if (estado === 'SUBSCRIBED') alCambiar();
            });
        });
      return () => {
        cerrado = true;
        if (canal) void cliente.removeChannel(canal);
      };
    },
    simulador: (proveedor) => simuladorDe(rpc, proveedor),
  };
}
