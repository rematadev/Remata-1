import { leerPuntos } from '@/lib/envios/leer';
import { leerVerificadas } from '@/lib/identidad/verificadas';
import { buscarLives, leerTags } from '@/lib/lives/buscar/consultar';
import { leerSilencio } from '@/lib/moderacion/silencio';
import { crearPagosBase, type ClientePagos } from '@/lib/pagos/base';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { CondicionProducto, Database, Json } from '@/lib/supabase/types';
import {
  SesionPerdida,
  type CambioLive, type CambioProducto, type FuenteLives, type Live, type Mensaje, type ProductoLive, type Reserva,
  type Respuesta,
} from './types';

type Tablas = Database['public']['Tables'];
type FilaLive = Tablas['lives']['Row'];
type FilaItem = Tablas['live_productos']['Row'];
// usuario_id no es legible: es dato privado.
type FilaMensaje = { id: string; autor_nombre: string; autor_foto?: string | null; texto: string; es_vendedor: boolean; es_moderador?: boolean; created_at: string };
type FilaReserva = Tablas['live_reservas']['Row'];
type FilaProducto = { id: string; titulo: string; descripcion: string; fotos: string[] | null; condicion: CondicionProducto; estado: string };
type FilaPerfil = { id: string; nombre_completo: string; zona: string | null; foto_perfil?: string | null };
type FilaSubasta = {
  producto_id: string; precio_actual: number | string; total_pujas: number; estado: string; finaliza_en: string;
};
/** Los estados del producto que reservar_producto_live acepta. */
const RESERVABLES = ['borrador', 'activo_precio_fijo', 'en_subasta'];

type Resultado = { data: unknown; error: { message: string } | null };
type Consulta = PromiseLike<Resultado> & {
  select(columnas: string): Consulta;
  eq(columna: string, valor: unknown): Consulta;
  in(columna: string, valores: unknown[]): Consulta;
  order(columna: string, opciones?: { ascending: boolean }): Consulta;
  limit(maximo: number): Consulta;
};
type Canal = {
  on(
    tipo: 'postgres_changes',
    filtro: { event: string; schema: string; table: string; filter?: string },
    fn: (payload: { new: unknown }) => void,
  ): Canal;
  on(tipo: 'system', filtro: Record<string, never>, fn: (aviso: { status?: string; message?: string }) => void): Canal;
  subscribe(fn?: (estado: string) => void): Canal;
};

/** Lo único que el feed usa del cliente de Supabase. */
export type ClienteLives = {
  from(tabla: string): Consulta;
  rpc(funcion: string, args?: Record<string, unknown>): PromiseLike<{ data: Json | null; error: { message: string } | null }>;
  channel(nombre: string): Canal;
  removeChannel(canal: Canal): unknown;
  realtime: { setAuth(token?: string): Promise<void> };
  auth: {
    getUser(): PromiseLike<{ data: { user: { id: string } | null }; error: { name: string; status?: number } | null }>;
    onAuthStateChange(fn: (evento: string, sesion: { access_token: string; user?: { id: string } } | null) => void): {
      data: { subscription: { unsubscribe(): void } };
    };
  };
};

const COLUMNAS_LIVE =
  'id, vendedor_id, titulo, estado, playback_url, producto_mostrado_id, mensajes_ocultos, iniciado_en';
const SIN_RESPUESTA = 'No pudimos completar la acción. Intentá de nuevo.';

async function leer<T>(consulta: Consulta): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

const unicos = (valores: string[]) => [...new Set(valores)];

const aItem = (f: CambioFila): CambioProducto => ({
  id: f.id,
  precio: Number(f.precio),
  estado: f.estado,
  venceEn: f.vence_en,
  compradorNombre: f.comprador_nombre,
  orden: f.orden,
  salioEn: f.salio_en,
});
type CambioFila = Pick<FilaItem, 'id' | 'precio' | 'estado' | 'vence_en' | 'comprador_nombre' | 'orden' | 'salio_en'>;

const aCambioLive = (f: FilaLive): CambioLive => ({
  estado: f.estado,
  productoMostradoId: f.producto_mostrado_id,
  mensajesOcultos: f.mensajes_ocultos ?? [],
  playbackUrl: f.playback_url,
});

const aMensaje = (f: FilaMensaje): Mensaje => ({
  id: f.id,
  esVendedor: f.es_vendedor,
  ...(f.es_moderador !== undefined ? { esModerador: f.es_moderador } : {}),
  autorNombre: f.autor_nombre,
  ...(f.autor_foto ? { autorFoto: f.autor_foto } : {}),
  texto: f.texto,
  creadoEn: f.created_at,
});

export function crearFuenteSupabase(cliente: ClienteLives, userId: string | null): FuenteLives {
  let canales = 0;
  const nombreCanal = (base: string) => `${base}-${(canales += 1)}-${Math.random().toString(36).slice(2, 8)}`;

  async function perfiles(ids: string[]) {
    const filas = ids.length
      ? await leer<FilaPerfil>(cliente.from('perfiles_publicos').select('id, nombre_completo, zona, foto_perfil').in('id', ids))
      : [];
    return new Map(filas.map((f) => [f.id, f]));
  }

  async function productos(ids: string[]) {
    const filas = ids.length
      ? await leer<FilaProducto>(cliente.from('productos').select('id, titulo, descripcion, fotos, condicion, estado').in('id', ids))
      : [];
    return new Map(filas.map((f) => [f.id, f]));
  }

  // Una falla de red o del servicio no es una sesión perdida: ahí decide la consulta.
  async function exigirSesion() {
    const { data, error } = await cliente.auth.getUser();
    if (data.user) {
      if (data.user.id !== userId) throw new SesionPerdida('La sesión es de otra cuenta.');
    } else if (!error || error.name === 'AuthSessionMissingError' || [400, 401, 403, 404].includes(error.status ?? 0)) {
      throw new SesionPerdida('La sesión se cerró.');
    }
  }

  async function componer(lives: FilaLive[]): Promise<Live[]> {
    if (!lives.length) return [];
    const items = await leer<FilaItem>(
      cliente
        .from('live_productos')
        .select('id, live_id, producto_id, precio, moneda, estado, vence_en, comprador_nombre, orden, salio_en, quitado_en')
        .in('live_id', lives.map((l) => l.id))
        .order('created_at', { ascending: true }),
    );
    const visibles = items.filter((i) => !i.quitado_en);
    const ids = unicos(visibles.map((i) => i.producto_id));
    const vendedorIds = unicos(lives.map((l) => l.vendedor_id));
    const [porProducto, porVendedor, puntos, subastas, tags, verificadas] = await Promise.all([
      productos(ids),
      perfiles(vendedorIds),
      leerPuntos(cliente, vendedorIds),
      ids.length
        ? leer<FilaSubasta>(cliente.from('subastas').select('producto_id, precio_actual, total_pujas, estado, finaliza_en').in('producto_id', ids))
        : Promise.resolve([]),
      leerTags(cliente, lives.map((l) => l.id)),
      leerVerificadas(cliente, vendedorIds),
    ]);
    const cierres = new Map(subastas.filter((s) => s.estado === 'activa').map((s) => [s.producto_id, s.finaliza_en]));
    const puja = new Map<string, number>();
    for (const s of subastas) {
      if (s.total_pujas > 0) puja.set(s.producto_id, Math.max(puja.get(s.producto_id) ?? 0, Number(s.precio_actual)));
    }

    return lives.map((live) => {
      const propios: ProductoLive[] = visibles
        // Al terminar el live, los borradores que no se vendieron dejan de ser visibles: no se listan sin nombre.
        .filter((i) => i.live_id === live.id && porProducto.has(i.producto_id))
        .map((i) => {
          const producto = porProducto.get(i.producto_id);
          return {
            ...aItem(i),
            liveId: i.live_id,
            productoId: i.producto_id,
            moneda: i.moneda,
            titulo: producto?.titulo ?? 'Producto',
            foto: producto?.fotos?.[0] ?? null,
            detalle: producto ? CONDICION_LABELS[producto.condicion] : '',
            descripcion: producto?.descripcion ?? '',
            pujaMasAlta: puja.get(i.producto_id) ?? null,
            entregas: puntos ? puntos.get(live.vendedor_id) ?? [] : undefined,
            noDisponible: i.estado === 'disponible' && producto !== undefined && !RESERVABLES.includes(producto.estado),
            subastaCierraEn: cierres.get(i.producto_id) ?? null,
          };
        });
      const vendedor = porVendedor.get(live.vendedor_id);
      return {
        ...aCambioLive(live),
        id: live.id,
        vendedorId: live.vendedor_id,
        vendedorNombre: vendedor?.nombre_completo ?? 'Vendedor',
        ...(vendedor?.foto_perfil ? { vendedorFoto: vendedor.foto_perfil } : {}),
        ...(verificadas.has(live.vendedor_id) ? { vendedorVerificado: true } : {}),
        zona: vendedor?.zona ?? null,
        titulo: live.titulo,
        ...(tags ? { tags: tags.get(live.id) ?? [] } : {}),
        poster: propios.find((p) => p.id === live.producto_mostrado_id)?.foto ?? null,
        productos: propios,
      };
    });
  }

  const unLive = (id: string) => leer<FilaLive>(cliente.from('lives').select(COLUMNAS_LIVE).eq('id', id));

  /** Con sesión autentica antes de unirse: un canal anónimo no puede filtrar por comprador_id. */
  function suscribir(base: string, preparar: (canal: Canal) => Canal, alConectar: () => void, alCambiarConexion?: (conectado: boolean) => void) {
    let canal: Canal | null = null;
    let espera: ReturnType<typeof setTimeout> | undefined;
    let fallos = 0;
    let cerrado = false;
    alCambiarConexion?.(false);

    function abrir() {
      const nuevo = preparar(cliente.channel(nombreCanal(base)));
      canal = nuevo;
      nuevo
        // SUBSCRIBED llega aunque el servidor rechace el filtro: el resultado real viene acá.
        .on('system', {}, (aviso) => {
          if (canal !== nuevo) return;
          if (aviso.status !== 'error') {
            fallos = 0;
            alCambiarConexion?.(true);
            alConectar();
            return;
          }
          console.error(`feed: Realtime rechazó ${base}`, aviso.message);
          canal = null;
          alCambiarConexion?.(false);
          void cliente.removeChannel(nuevo);
          espera = setTimeout(conectar, Math.min(1000 * 2 ** fallos++, 30_000));
        })
        .subscribe((estado) => {
          if (canal !== nuevo) return;
          if (estado === 'SUBSCRIBED') alConectar();
          else alCambiarConexion?.(false);
        });
    }

    function conectar() {
      if (!userId) return abrir();
      void cliente.realtime
        .setAuth()
        .catch((error: unknown) => console.error('feed: no se pudo autenticar Realtime', error))
        .then(() => {
          if (!cerrado) abrir();
        });
    }

    conectar();
    return () => {
      cerrado = true;
      clearTimeout(espera);
      if (canal) void cliente.removeChannel(canal);
      canal = null;
    };
  }

  async function rpc(funcion: string, args: Record<string, unknown>): Promise<Respuesta> {
    const { data, error } = await cliente.rpc(funcion, args);
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      console.error(`${funcion} falló`, error?.message);
      return { ok: false, codigo: null, error: SIN_RESPUESTA };
    }
    if (data.ok === true) {
      return {
        ok: true,
        reservaId: typeof data.reserva_id === 'string' ? data.reserva_id : undefined,
        venceEn: typeof data.vence_en === 'string' ? data.vence_en : undefined,
        mensajeId: typeof data.mensaje_id === 'string' ? data.mensaje_id : undefined,
      };
    }
    return {
      ok: false,
      codigo: typeof data.codigo === 'string' ? data.codigo : null,
      error: typeof data.error === 'string' ? data.error : SIN_RESPUESTA,
      precio: data.precio === undefined || data.precio === null ? undefined : Number(data.precio),
      ...(data.codigo === 'SILENCIADO' ? leerSilencio(data) : {}),
    };
  }

  return {
    pagos: userId ? crearPagosBase(cliente as unknown as ClientePagos, userId) : undefined,
    async listar(primeroId) {
      const alAire = await leer<FilaLive>(
        cliente.from('lives').select(COLUMNAS_LIVE).eq('estado', 'en_vivo').order('iniciado_en', { ascending: false }).limit(20),
      );
      const pedido = primeroId
        ? (alAire.find((l) => l.id === primeroId) ?? (await unLive(primeroId))[0])
        : undefined;
      return componer(pedido ? [pedido, ...alAire.filter((l) => l.id !== pedido.id)] : alAire);
    },
    async alAire() {
      const filas = await leer<Pick<FilaLive, 'id'>>(
        cliente.from('lives').select('id').eq('estado', 'en_vivo').order('iniciado_en', { ascending: false }).limit(20),
      );
      return filas.map((f) => f.id);
    },
    buscar: (texto) => buscarLives(cliente, texto),
    suscribirAlAire(alCambiar) {
      return suscribir(
        'lives-al-aire',
        (canal) => canal.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'lives', filter: 'estado=eq.en_vivo' }, () => alCambiar()),
        alCambiar,
      );
    },
    async obtener(liveId) {
      return (await componer(await unLive(liveId)))[0] ?? null;
    },
    async mensajes(liveId) {
      const filas = await leer<FilaMensaje>(
        cliente
          .from('live_mensajes')
          .select('id, autor_nombre, autor_foto, texto, es_vendedor, es_moderador, created_at')
          .eq('live_id', liveId)
          .order('created_at', { ascending: false })
          .limit(50),
      );
      return filas.map(aMensaje).sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
    },
    async reservas() {
      if (!userId) return [];
      await exigirSesion();
      const filas = await leer<FilaReserva>(
        cliente
          .from('live_reservas')
          .select('id, live_id, live_producto_id, producto_id, vendedor_id, precio, moneda, estado, vence_en, pago_reportado_en, rehabilitada_en')
          .eq('comprador_id', userId)
          .order('created_at', { ascending: false })
          .limit(20),
      );
      const [porProducto, porVendedor] = await Promise.all([
        productos(unicos(filas.map((f) => f.producto_id))),
        perfiles(unicos(filas.map((f) => f.vendedor_id))),
      ]);
      return filas.map(
        (f): Reserva => ({
          id: f.id,
          liveId: f.live_id,
          liveProductoId: f.live_producto_id,
          productoId: f.producto_id,
          precio: Number(f.precio),
          moneda: f.moneda,
          estado: f.estado,
          venceEn: f.vence_en,
          pagoReportadoEn: f.pago_reportado_en,
          puedeVolver: f.rehabilitada_en !== null,
          titulo: porProducto.get(f.producto_id)?.titulo ?? 'Producto',
          foto: porProducto.get(f.producto_id)?.fotos?.[0] ?? null,
          vendedorNombre: porVendedor.get(f.vendedor_id)?.nombre_completo ?? 'Vendedor',
        }),
      );
    },
    suscribirLive(liveId, eventos) {
      return suscribir(
        `live-${liveId}`,
        (canal) =>
          canal
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'lives', filter: `id=eq.${liveId}` }, (p) =>
              eventos.onLive(aCambioLive(p.new as FilaLive)),
            )
            .on('postgres_changes', { event: '*', schema: 'public', table: 'live_productos', filter: `live_id=eq.${liveId}` }, (p) => {
              const fila = p.new as FilaItem;
              if (fila.id && !fila.quitado_en) eventos.onProducto(aItem(fila));
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_mensajes', filter: `live_id=eq.${liveId}` }, (p) =>
              eventos.onMensaje(aMensaje(p.new as FilaMensaje)),
            ),
        eventos.onSincronizar,
        eventos.onConexion,
      );
    },
    suscribirReservas(alCambiar) {
      if (!userId) return () => {};
      const { data } = cliente.auth.onAuthStateChange((evento, sesion) => {
        if (evento === 'SIGNED_OUT' || (evento === 'SIGNED_IN' && sesion?.user && sesion.user.id !== userId)) {
          // Fuera del callback: consultar dentro puede trabar el candado de auth.
          setTimeout(alCambiar, 0);
        } else if (sesion && (evento === 'TOKEN_REFRESHED' || evento === 'SIGNED_IN')) {
          void cliente.realtime.setAuth(sesion.access_token);
        }
      });
      const salir = suscribir(
        'reservas',
        (canal) =>
          canal.on('postgres_changes', { event: '*', schema: 'public', table: 'live_reservas', filter: `comprador_id=eq.${userId}` }, () =>
            alCambiar(),
          ),
        alCambiar,
      );
      return () => {
        data.subscription.unsubscribe();
        salir();
      };
    },
    async habilitada() {
      const { data, error } = await cliente.rpc('mi_cuenta_remata_habilitada');
      if (error) throw new Error(error.message);
      return data !== false;
    },
    reservar: (liveProductoId, precioVisto) =>
      rpc('reservar_producto_live', { p_live_producto_id: liveProductoId, p_precio_visto: precioVisto }),
    reportarPago: (reservaId) => rpc('reportar_pago_reserva', { p_reserva_id: reservaId }),
    liberar: (reservaId) => rpc('liberar_reserva', { p_reserva_id: reservaId }),
    async vencer() {
      const { error } = await cliente.rpc('vencer_reservas_live');
      if (error) throw new Error(error.message);
    },
    enviarMensaje: (liveId, texto) => rpc('enviar_mensaje_live', { p_live_id: liveId, p_texto: texto }),
    async miSilencio(liveId) {
      if (!userId) return null;
      const { data, error } = await cliente.rpc('mi_silencio', { p_live_id: liveId });
      if (error || !data || typeof data !== 'object' || Array.isArray(data) || data.ok !== true) {
        throw new Error(error?.message ?? 'mi_silencio sin respuesta');
      }
      const { silencio } = data;
      return silencio && typeof silencio === 'object' && !Array.isArray(silencio) ? leerSilencio(silencio) : null;
    },
  };
}
