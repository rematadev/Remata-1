import { CORREGIDA_POR_REMATA, corregidaPorRemata } from '@/lib/moderacion/corregida-por-remata';
import { leerAvisos } from '@/lib/avisos-remata/leer';
import { errorSilencio } from '@/lib/moderacion/silencio';
import { getSubcategoria } from '@/lib/categorias/catalogo';
import { leerPagosActivos } from '../pagos-activos';
import { crearFuenteSupabase, type ClienteLives } from '@/lib/lives/feed/fuente-supabase';
import type { FinalizarLiveResult, PrepararCanalResult } from '@/lib/lives/action-state';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { CondicionProducto, Json } from '@/lib/supabase/types';
import type { FuenteEstudio, ProductoCatalogo, ReservaVencida, ReservaVendedor, Resultado, ResultadoPase, ResultadoTags, SinRecompra } from './types';

export type AccionesLive = {
  prepararCanalLive(liveId: string): Promise<PrepararCanalResult>;
  finalizarLive(liveId: string): Promise<FinalizarLiveResult>;
};

type FilaProducto = {
  id: string;
  titulo: string;
  descripcion: string;
  fotos: Json;
  condicion: CondicionProducto;
  precio_base: number | string;
  moneda: string;
  estado: string;
  subcategoria_id: string;
};
type FilaSubasta = { producto_id: string; precio_actual: number | string; total_pujas: number };
type FilaReserva = {
  id: string;
  live_id: string;
  live_producto_id: string;
  producto_id: string;
  subasta_id: string | null;
  precio: number | string;
  moneda: string;
  vence_en: string;
  pago_reportado_en: string | null;
};

const VENDIBLES = ['borrador', 'activo_precio_fijo', 'en_subasta'];
const AVISAR_VENCIDAS_MS = 24 * 60 * 60_000;
const MAXIMO_VENCIDAS = 20;
const SIN_RESPUESTA = 'No pudimos completar la acción. Intentá de nuevo.';

async function leer<T>(consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

const primeraFoto = (fotos: Json | undefined) => (Array.isArray(fotos) && typeof fotos[0] === 'string' ? fotos[0] : null);

export function crearFuenteEstudioSupabase(cliente: ClienteLives, userId: string, acciones: AccionesLive): FuenteEstudio {
  // Lectura del live, productos, chat y Realtime: la misma que ve el comprador.
  const feed = crearFuenteSupabase(cliente, userId);

  function rpc(funcion: 'pasar_siguiente_live', args: Record<string, unknown>, campoId: 'live_producto_id'): Promise<ResultadoPase>;
  function rpc(funcion: string, args: Record<string, unknown>, campoId?: string): Promise<Resultado>;
  async function rpc(funcion: string, args: Record<string, unknown>, campoId?: string): Promise<Resultado | ResultadoPase> {
    const { data, error } = await cliente.rpc(funcion, args);
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      console.error(`estudio: ${funcion} falló`, error?.message);
      if (corregidaPorRemata(error)) return { ok: false, codigo: 'CORREGIDA_POR_REMATA', error: CORREGIDA_POR_REMATA };
      return { ok: false, codigo: null, error: SIN_RESPUESTA };
    }
    if (data.ok === true) {
      const id = campoId ? data[campoId] : undefined;
      if (funcion === 'pasar_siguiente_live') {
        return typeof id === 'string' || id === null ? { ok: true, id } : { ok: false, codigo: null, error: SIN_RESPUESTA };
      }
      return typeof id === 'string' ? { ok: true, id } : { ok: true };
    }
    if (data.codigo === 'PRODUCTO_RETIRADO') {
      return { ok: false, codigo: data.codigo, error: 'Remata sacó este producto de este live y no se puede volver a poner.' };
    }
    if (data.codigo === 'SILENCIADO') return { ok: false, codigo: data.codigo, error: errorSilencio(data) };
    return {
      ok: false,
      codigo: typeof data.codigo === 'string' ? data.codigo : null,
      error: typeof data.error === 'string' ? data.error : SIN_RESPUESTA,
    };
  }

  return {
    habilitada: () => feed.habilitada(),
    pagosActivos: () => leerPagosActivos(cliente),
    obtener: (liveId) => feed.obtener(liveId),
    mensajes: (liveId) => feed.mensajes(liveId),
    suscribirLive: (liveId, eventos) => feed.suscribirLive(liveId, eventos),
    vencer: () => feed.vencer(),
    avisosRemata: () => leerAvisos(cliente),
    async liveAbierto() {
      const [fila] = await leer<{ id: string }>(
        cliente.from('lives').select('id').eq('vendedor_id', userId).in('estado', ['preparando', 'en_vivo']).limit(1),
      );
      return fila ? feed.obtener(fila.id) : null;
    },
    async catalogo() {
      const productos = await leer<FilaProducto>(
        cliente
          .from('productos')
          .select('id, titulo, descripcion, fotos, condicion, precio_base, moneda, estado, subcategoria_id')
          .eq('vendedor_id', userId)
          .in('estado', VENDIBLES)
          .order('created_at', { ascending: false }),
      );
      const subastas = productos.length
        ? await leer<FilaSubasta>(
            cliente.from('subastas').select('producto_id, precio_actual, total_pujas').in('producto_id', productos.map((p) => p.id)),
          )
        : [];
      return productos.map((p): ProductoCatalogo => {
        const pujas = subastas.filter((s) => s.producto_id === p.id && s.total_pujas > 0).map((s) => Number(s.precio_actual));
        return {
          id: p.id,
          titulo: p.titulo,
          foto: primeraFoto(p.fotos),
          subcategoria: getSubcategoria(p.subcategoria_id)?.nombre,
          descripcion: p.descripcion,
          detalle: CONDICION_LABELS[p.condicion],
          precioBase: Number(p.precio_base),
          moneda: p.moneda,
          enSubasta: p.estado === 'en_subasta',
          pujaMasAlta: pujas.length ? Math.max(...pujas) : null,
        };
      });
    },
    async tags(liveId) {
      const filas = await leer<{ tag: string }>(cliente.from('live_tags').select('tag').eq('live_id', liveId).order('orden', { ascending: true }));
      return filas.map((f) => f.tag);
    },
    async guardarTags(liveId, tags, version): Promise<ResultadoTags> {
      const { data, error } = await cliente.rpc('guardar_tags_live', { p_live_id: liveId, p_tags: tags, p_version: version });
      const salida = !error && data && typeof data === 'object' && !Array.isArray(data) ? data : null;
      const actual = typeof salida?.version === 'number' ? salida.version : undefined;
      if (salida?.ok === true && Array.isArray(salida.tags) && actual !== undefined) return { ok: true, tags: salida.tags as string[], version: actual };
      if (!salida || salida.ok === true) console.error('estudio: guardar_tags_live falló', error?.message);
      return {
        ok: false,
        codigo: typeof salida?.codigo === 'string' ? salida.codigo : null,
        error: typeof salida?.error === 'string' ? salida.error : SIN_RESPUESTA,
        version: actual,
      };
    },
    async reservas() {
      const filas = await leer<FilaReserva>(
        cliente
          .from('live_reservas')
          .select('id, live_id, live_producto_id, producto_id, subasta_id, precio, moneda, vence_en, pago_reportado_en')
          .eq('vendedor_id', userId)
          .eq('estado', 'abierta')
          .order('vence_en', { ascending: true }),
      );
      if (!filas.length) return [];
      const [items, productos] = await Promise.all([
        leer<{ id: string; comprador_nombre: string | null }>(
          cliente.from('live_productos').select('id, comprador_nombre').in('id', filas.map((f) => f.live_producto_id)),
        ),
        leer<Pick<FilaProducto, 'id' | 'titulo' | 'fotos'>>(
          cliente.from('productos').select('id, titulo, fotos').in('id', filas.map((f) => f.producto_id)),
        ),
      ]);
      return filas.map((f): ReservaVendedor => {
        const producto = productos.find((p) => p.id === f.producto_id);
        return {
          id: f.id,
          liveId: f.live_id,
          liveProductoId: f.live_producto_id,
          precio: Number(f.precio),
          moneda: f.moneda,
          venceEn: f.vence_en,
          pagoReportadoEn: f.pago_reportado_en,
          enSubasta: f.subasta_id !== null,
          titulo: producto?.titulo ?? 'Producto',
          foto: primeraFoto(producto?.fotos),
          compradorNombre: items.find((i) => i.id === f.live_producto_id)?.comprador_nombre ?? 'Comprador',
        };
      });
    },
    async sinRecompra(liveId) {
      const { data, error } = await cliente.rpc('listar_sin_recompra_live', { p_live_id: liveId });
      const personas = data && typeof data === 'object' && !Array.isArray(data) ? data.personas : null;
      if (error || !Array.isArray(personas)) throw new Error(error?.message ?? 'No pudimos leer quiénes no pueden volver a comprar.');
      return (personas as { reserva_id: string; titulo: string; estado: SinRecompra['estado']; comprador_nombre: string | null }[]).map((p) => ({
        id: p.reserva_id, titulo: p.titulo, estado: p.estado, compradorNombre: p.comprador_nombre ?? 'Un comprador',
      }));
    },
    permitirRecompra: (id) => rpc('permitir_recompra_live', { p_reserva_id: id }),
    async vencidas() {
      const ultimas = await leer<Pick<FilaReserva, 'id' | 'live_id' | 'live_producto_id' | 'producto_id' | 'precio' | 'moneda' | 'pago_reportado_en'> &
        { resuelta_en: string; estado: 'vencida' | 'liberada' }>(
        cliente
          .from('live_reservas')
          .select('id, live_id, live_producto_id, producto_id, precio, moneda, pago_reportado_en, resuelta_en, estado')
          .eq('vendedor_id', userId)
          .in('estado', ['vencida', 'liberada'])
          .order('resuelta_en', { ascending: false })
          .limit(MAXIMO_VENCIDAS),
      );
      const desde = Date.now() - AVISAR_VENCIDAS_MS;
      const filas = ultimas.filter((f) => Date.parse(f.resuelta_en) > desde);
      if (!filas.length) return [];
      const productos = await leer<Pick<FilaProducto, 'id' | 'titulo'>>(
        cliente.from('productos').select('id, titulo').in('id', filas.map((f) => f.producto_id)),
      );
      return filas.map((f): ReservaVencida => ({
        id: f.id,
        titulo: productos.find((p) => p.id === f.producto_id)?.titulo ?? 'Producto',
        precio: Number(f.precio),
        moneda: f.moneda,
        pagoReportado: f.pago_reportado_en !== null,
        compradorNombre: null,
        liveId: f.live_id,
        liveProductoId: f.live_producto_id,
        estado: f.estado,
        resueltaEn: f.resuelta_en,
      }));
    },
    suscribirReservas(alCambiar) {
      let cerrado = false;
      let canal: ReturnType<ClienteLives['channel']> | null = null;
      const { data } = cliente.auth.onAuthStateChange((evento, sesion) => {
        if (sesion && (evento === 'TOKEN_REFRESHED' || evento === 'SIGNED_IN')) void cliente.realtime.setAuth(sesion.access_token);
      });
      // Autenticar antes de unirse: un canal anónimo no puede filtrar por vendedor_id.
      void cliente.realtime
        .setAuth()
        .catch((error: unknown) => console.error('estudio: no se pudo autenticar Realtime', error))
        .then(() => {
          if (cerrado) return;
          canal = cliente
            .channel(`vendedor-reservas-${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'live_reservas', filter: `vendedor_id=eq.${userId}` }, () =>
              alCambiar(),
            );
          canal.subscribe((estado) => {
            if (estado === 'SUBSCRIBED') alCambiar();
          });
        });
      return () => {
        cerrado = true;
        data.subscription.unsubscribe();
        if (canal) void cliente.removeChannel(canal);
      };
    },
    crearLive: (titulo) => rpc('crear_live', { p_titulo: titulo }, 'live_id'),
    agregarProducto: (liveId, productoId, precio) =>
      rpc('agregar_producto_live', { p_live_id: liveId, p_producto_id: productoId, p_precio: precio }, 'live_producto_id'),
    actualizarPrecio: (liveProductoId, precio) =>
      rpc('actualizar_precio_live', { p_live_producto_id: liveProductoId, p_precio: precio }),
    pasarSiguiente: (liveId, desde) =>
      rpc('pasar_siguiente_live', { p_live_id: liveId, p_desde: desde }, 'live_producto_id'),
    reordenar: (liveId, ids) => rpc('reordenar_productos_live', { p_live_id: liveId, p_ids: ids }),
    editar: (id, precio, descripcion) =>
      rpc('editar_producto_live', { p_live_producto_id: id, p_precio: precio, p_descripcion: descripcion }),
    quitar: (id) => rpc('quitar_producto_live', { p_live_producto_id: id }),
    mostrar: (liveId, liveProductoId) => rpc('mostrar_producto_live', { p_live_id: liveId, p_live_producto_id: liveProductoId }),
    iniciar: (liveId) => rpc('iniciar_live', { p_live_id: liveId }),
    confirmarPago: (reservaId) => rpc('confirmar_pago_reserva', { p_reserva_id: reservaId }),
    enviarMensaje: (liveId, texto) => rpc('enviar_mensaje_live', { p_live_id: liveId, p_texto: texto }),
    ocultarMensaje: (mensajeId) => rpc('ocultar_mensaje_live', { p_mensaje_id: mensajeId }),
    prepararCanal: (liveId) => acciones.prepararCanalLive(liveId),
    async finalizar(liveId) {
      const salida = await acciones.finalizarLive(liveId);
      return salida.ok ? { ok: true } : { ok: false, codigo: null, error: salida.error };
    },
  };
}
