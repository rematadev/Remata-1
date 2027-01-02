import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import type { CalificacionItem, Categoria, SubastaDetalle, SubastaFeedItem, TiendaPublica, VendedorStats, OrdenDetalle, OrdenResumen, ReputacionResumen } from './types';
import { ESTADOS_EN_JUEGO, estaEnJuego, pausadasAlFinal } from './pausa';
import { CATEGORIAS } from '@/lib/categorias/catalogo';
import { leerPuntos } from '@/lib/envios/leer';
import { leerVerificadas } from '@/lib/identidad/verificadas';
import type { ClientePagos } from '@/lib/pagos/base';
import { crearOrdenResumenMock, mapearOrdenDetalle, mapearOrdenResumen } from './ordenes';
import {
  MOCK_SUBASTAS,
  MOCK_COMPRADOR_ID,
  getMockSubastaDetalle,
  getMockTienda,
  getMockVendedorStats,
  getMockOrdenDetalle,
  getMockReputacion,
} from '@/lib/mocks/data';

// Row types shorthand
type SubastaRow = Database['public']['Tables']['subastas']['Row'];
type ProductoRow = Database['public']['Tables']['productos']['Row'];
// Otros usuarios se leen de perfiles_publicos: RLS de usuarios solo deja leer la fila propia.
type PerfilPublico = Pick<Database['public']['Views']['perfiles_publicos']['Row'], 'id' | 'nombre_completo'>;
const COLUMNAS_PERFIL = 'id, nombre_completo';
// Only the public store asks for the phone: the view returns null unless the seller opted in (S6).
type PerfilPublicoTienda = Pick<
  Database['public']['Views']['perfiles_publicos']['Row'],
  'id' | 'nombre_completo' | 'telefono' | 'ciudad' | 'zona'
>;
const COLUMNAS_PERFIL_TIENDA = 'id, nombre_completo, telefono, ciudad, zona';
type TiendaRow = Database['public']['Tables']['tiendas']['Row'];
type CategoriaRow = Database['public']['Tables']['categorias']['Row'];
type OrdenRow = Database['public']['Tables']['ordenes']['Row'];

type SupabaseClient = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;

/**
 * Hidrata rows de subastas con producto y vendedor.
 * Lógica compartida para evitar duplicación entre queries.
 */
async function hidratarSubastas(
  supabase: SupabaseClient,
  rows: SubastaRow[]
): Promise<SubastaFeedItem[]> {
  if (rows.length === 0) return [];

  // Traer productos
  const productoIds = [...new Set(rows.map((s) => s.producto_id))];
  const { data: productosRaw } = await supabase
    .from('productos')
    .select('*')
    .in('id', productoIds);

  const productos = (productosRaw ?? []) as ProductoRow[];
  const productoMap = new Map(productos.map((p) => [p.id, p]));

  // Traer vendedores
  const vendedorIds = [...new Set(rows.map((s) => s.vendedor_id))];
  const { data: vendedoresRaw } = await supabase
    .from('perfiles_publicos')
    .select(COLUMNAS_PERFIL)
    .in('id', vendedorIds);

  const vendedores = (vendedoresRaw ?? []) as PerfilPublico[];
  const vendedorMap = new Map(vendedores.map((v) => [v.id, v]));

  // Traer slugs de tiendas
  const [{ data: tiendasRaw }, verificadas] = await Promise.all([
    supabase.from('tiendas').select('*').in('usuario_id', vendedorIds),
    leerVerificadas(supabase, vendedorIds),
  ]);

  const tiendas = (tiendasRaw ?? []) as TiendaRow[];
  const slugPorVendedor = new Map(tiendas.map((t) => [t.usuario_id, t.slug]));

  return rows
    .map((row): SubastaFeedItem | null => {
      const producto = productoMap.get(row.producto_id);
      const vendedor = vendedorMap.get(row.vendedor_id);

      if (!producto || !vendedor) return null;

      const fotos = Array.isArray(producto.fotos) ? (producto.fotos as string[]) : [];

      return {
        id: row.id,
        estado: row.estado,
        precioActual: row.precio_actual,
        incrementoMinimo: row.incremento_minimo,
        moneda: row.moneda,
        totalPujas: row.total_pujas,
        iniciaEn: row.inicia_en,
        finalizaEn: row.finaliza_en,
        producto: {
          id: producto.id,
          titulo: producto.titulo,
          condicion: producto.condicion,
          fotos,
          categoriaId: producto.categoria_id,
          subcategoriaId: producto.subcategoria_id
        },
        vendedor: {
          id: vendedor.id,
          nombreCompleto: vendedor.nombre_completo,
          tiendaSlug: slugPorVendedor.get(vendedor.id) ?? null,
          ...(verificadas.has(vendedor.id) ? { verificado: true } : {})
        }
      } satisfies SubastaFeedItem;
    })
    .filter((item): item is SubastaFeedItem => item !== null);
}

/**
 * Trae las subastas activas para el feed público.
 * Ordena por las que terminan más pronto primero (urgencia).
 */
export async function getSubastasActivas(): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return pausadasAlFinal(MOCK_SUBASTAS.filter((s) => estaEnJuego(s.estado))
      .sort((a, b) => new Date(a.finalizaEn).getTime() - new Date(b.finalizaEn).getTime()));
  }

  const { data: subastas, error: subastasError } = await supabase
    .from('subastas')
    .select('*')
    .in('estado', ESTADOS_EN_JUEGO)
    .order('finaliza_en', { ascending: true });

  if (subastasError || !subastas || subastas.length === 0) {
    return [];
  }

  return pausadasAlFinal(await hidratarSubastas(supabase, subastas as SubastaRow[]));
}

/** Las pausadas solo ocupan los lugares que las activas dejan libres. */
async function paraPortada(
  supabase: SupabaseClient,
  limit: number,
  consulta: (estado: 'activa' | 'pausada') => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<SubastaFeedItem[]> {
  const respuestas = await Promise.all([consulta('activa'), consulta('pausada')]);
  const filas = respuestas.flatMap(({ data, error }) => (error ? [] : ((data ?? []) as SubastaRow[])));
  return hidratarSubastas(supabase, filas.slice(0, limit));
}

/**
 * Subastas más calientes: ordenadas por cantidad de pujas (demanda real).
 * Para la landing — máximo `limit` resultados.
 */
export async function getSubastasCalientes(limit = 6): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return pausadasAlFinal(MOCK_SUBASTAS
      .filter((s) => estaEnJuego(s.estado) && s.totalPujas > 0)
      .sort((a, b) => b.totalPujas - a.totalPujas))
      .slice(0, limit);
  }

  return paraPortada(supabase, limit, (estado) => supabase
    .from('subastas')
    .select('*')
    .eq('estado', estado)
    .gt('total_pujas', 0)
    .order('total_pujas', { ascending: false })
    .limit(limit));
}

/**
 * Subastas cerrando pronto: ordenadas por las que terminan antes.
 * Para la landing — máximo `limit` resultados.
 */
export async function getSubastasCerrandoPronto(limit = 6): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  const ahora = new Date().toISOString();

  if (!supabase) {
    return pausadasAlFinal(MOCK_SUBASTAS
      .filter((s) => s.estado === 'pausada' || (s.estado === 'activa' && s.finalizaEn > ahora))
      .sort((a, b) => new Date(a.finalizaEn).getTime() - new Date(b.finalizaEn).getTime()))
      .slice(0, limit);
  }

  return paraPortada(supabase, limit, (estado) => {
    const base = supabase.from('subastas').select('*').eq('estado', estado);
    // Una pausada tiene el reloj detenido: su finaliza_en puede haber quedado atrás.
    return (estado === 'activa' ? base.gt('finaliza_en', ahora) : base)
      .order('finaliza_en', { ascending: true })
      .limit(limit);
  });
}

/**
 * Trae TODAS las subastas de un vendedor (activas, finalizadas, canceladas).
 * Ordena por más recientes primero.
 */
export async function getSubastasPorVendedor(vendedorId: string): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return MOCK_SUBASTAS.filter((s) => s.vendedor.id === vendedorId);
  }

  const { data, error } = await supabase
    .from('subastas')
    .select('*')
    .eq('vendedor_id', vendedorId)
    .order('created_at', { ascending: false });

  if (error || !data || data.length === 0) {
    return [];
  }

  return hidratarSubastas(supabase, data as SubastaRow[]);
}

/**
 * Trae una subasta por su ID con todos los datos para la vista de detalle.
 */
export async function getSubastaById(id: string): Promise<SubastaDetalle | null> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return getMockSubastaDetalle(id);
  }

  const { data: subastaRaw, error: subastaError } = await supabase
    .from('subastas')
    .select('*')
    .eq('id', id)
    .single();

  if (subastaError || !subastaRaw) {
    return null;
  }

  const subasta = subastaRaw as SubastaRow;

  const { data: productoRaw } = await supabase
    .from('productos')
    .select('*')
    .eq('id', subasta.producto_id)
    .single();

  if (!productoRaw) return null;
  const producto = productoRaw as ProductoRow;

  const { data: vendedorRaw } = await supabase
    .from('perfiles_publicos')
    .select(COLUMNAS_PERFIL)
    .eq('id', subasta.vendedor_id)
    .single();

  if (!vendedorRaw) return null;
  const vendedor = vendedorRaw as PerfilPublico;

  const [{ data: tiendaRaw }, puntos, verificadas] = await Promise.all([
    supabase.from('tiendas').select('*').eq('usuario_id', vendedor.id).maybeSingle(),
    leerPuntos(supabase, [vendedor.id]),
    leerVerificadas(supabase, [vendedor.id]),
  ]);

  const tienda = tiendaRaw as TiendaRow | null;
  const fotos = Array.isArray(producto.fotos) ? (producto.fotos as string[]) : [];

  return {
    id: subasta.id,
    estado: subasta.estado,
    precioActual: subasta.precio_actual,
    incrementoMinimo: subasta.incremento_minimo,
    moneda: subasta.moneda,
    totalPujas: subasta.total_pujas,
    iniciaEn: subasta.inicia_en,
    finalizaEn: subasta.finaliza_en,
    entregas: puntos ? puntos.get(vendedor.id) ?? [] : undefined,
    ganadorId: subasta.ganador_id,
    precioReserva: subasta.precio_reserva,
    vendidaEnLive: subasta.estado === 'cancelada' && producto.estado === 'vendido',
    producto: {
      id: producto.id,
      titulo: producto.titulo,
      descripcion: producto.descripcion,
      condicion: producto.condicion,
      fotos,
      categoriaId: producto.categoria_id,
      subcategoriaId: producto.subcategoria_id,
      precioBase: producto.precio_base
    },
    vendedor: {
      id: vendedor.id,
      nombreCompleto: vendedor.nombre_completo,
      tiendaSlug: tienda?.slug ?? null,
      ...(verificadas.has(vendedor.id) ? { verificado: true } : {})
    }
  };
}

/**
 * Trae una tienda por su slug con datos del vendedor.
 * Para la vista pública /tiendas/[slug].
 */
export async function getTiendaPorSlug(slug: string): Promise<TiendaPublica | null> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return getMockTienda(slug);
  }

  const { data: tienda, error: tiendaError } = await supabase
    .from('tiendas')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (tiendaError || !tienda) {
    return null;
  }

  const t = tienda as TiendaRow;

  const { data: vendedorRaw } = await supabase
    .from('perfiles_publicos')
    .select(COLUMNAS_PERFIL_TIENDA)
    .eq('id', t.usuario_id)
    .single();

  if (!vendedorRaw) return null;
  const vendedor = vendedorRaw as PerfilPublicoTienda;

  return {
    slug: t.slug,
    vendedor: {
      id: vendedor.id,
      nombreCompleto: vendedor.nombre_completo,
      telefono: vendedor.telefono ?? null,
      ciudad: vendedor.ciudad ?? null,
      zona: vendedor.zona ?? null,
    },
    creadaEn: t.created_at,
  };
}

/** Para el encabezado de la tienda, que puede no tener subastas. */
export async function estaVerificado(usuarioId: string): Promise<boolean> {
  const supabase = await createServerSupabaseClient();
  return supabase ? (await leerVerificadas(supabase, [usuarioId])).has(usuarioId) : false;
}

/**
 * Trae subastas activas de un vendedor para su tienda pública.
 */
export async function getSubastasActivasPorVendedor(vendedorId: string): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return pausadasAlFinal(MOCK_SUBASTAS.filter((s) => s.vendedor.id === vendedorId && estaEnJuego(s.estado)));
  }

  const { data, error } = await supabase
    .from('subastas')
    .select('*')
    .eq('vendedor_id', vendedorId)
    .in('estado', ESTADOS_EN_JUEGO)
    .order('finaliza_en', { ascending: true });

  if (error || !data || data.length === 0) {
    return [];
  }

  return pausadasAlFinal(await hidratarSubastas(supabase, data as SubastaRow[]));
}

/**
 * Trae subastas donde el usuario es ganador (finalizadas).
 * Para /mis-ordenes — mientras no exista tabla ordenes.
 */
export async function getSubastasGanadas(compradorId: string): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    if (compradorId === MOCK_COMPRADOR_ID) {
      return MOCK_SUBASTAS.filter((s) => s.estado === 'finalizada');
    }
    return [];
  }

  const { data, error } = await supabase
    .from('subastas')
    .select('*')
    .eq('ganador_id', compradorId)
    .eq('estado', 'finalizada')
    .order('finalizada_real_en', { ascending: false });

  if (error || !data || data.length === 0) {
    return [];
  }

  return hidratarSubastas(supabase, data as SubastaRow[]);
}

/**
 * Trae subastas activas donde el usuario tiene pujas.
 * Para /mis-ordenes tab "Pujando".
 */
export async function getSubastasDondePuje(compradorId: string): Promise<SubastaFeedItem[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    if (compradorId === MOCK_COMPRADOR_ID) {
      // Simular que el comprador pujó en las primeras 4 activas
      // Simular que también pujó en la que está en pausa
      return pausadasAlFinal([
        ...MOCK_SUBASTAS.filter((s) => s.estado === 'activa').slice(0, 4),
        ...MOCK_SUBASTAS.filter((s) => s.estado === 'pausada'),
      ]);
    }
    return [];
  }

  // Traer IDs de subastas donde este comprador pujó
  type PujaRow = Database['public']['Tables']['pujas']['Row'];

  const { data: pujasRaw, error: pujasError } = await supabase
    .from('pujas')
    .select('*')
    .eq('comprador_id', compradorId);

  if (pujasError || !pujasRaw || pujasRaw.length === 0) {
    return [];
  }

  const pujas = pujasRaw as PujaRow[];
  const subastaIds = [...new Set(pujas.map((p) => p.subasta_id))];

  const { data, error } = await supabase
    .from('subastas')
    .select('*')
    .in('id', subastaIds)
    .in('estado', ESTADOS_EN_JUEGO)
    .order('finaliza_en', { ascending: true });

  if (error || !data || data.length === 0) {
    return [];
  }

  return pausadasAlFinal(await hidratarSubastas(supabase, data as SubastaRow[]));
}

/**
 * Estadísticas del vendedor para el dashboard /vender.
 * Cuenta subastas por estado y suma ingresos de finalizadas.
 */
export async function getVendedorStats(vendedorId: string): Promise<VendedorStats> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return getMockVendedorStats(vendedorId);
  }

  const { data, error } = await supabase
    .from('subastas')
    .select('*')
    .eq('vendedor_id', vendedorId);

  if (error || !data) {
    return { subastasActivas: 0, subastasFinalizadas: 0, totalPujas: 0, ingresosTotales: 0, subastasCanceladas: 0 };
  }

  const rows = data as SubastaRow[];

  const activas = rows.filter((s) => estaEnJuego(s.estado));
  let finalizadas = rows.filter((s) => s.estado === 'finalizada');
  if (finalizadas.length) {
    // La columna todavía no está en los tipos generados.
    const { data: impagas } = await (supabase as unknown as ClientePagos).from('ordenes').select('subasta_id')
      .eq('motivo_cancelacion', 'sin_pago').in('subasta_id', finalizadas.map((s) => s.id));
    const sinPagar = new Set(((impagas ?? []) as { subasta_id: string }[]).map((o) => o.subasta_id));
    finalizadas = finalizadas.filter((s) => !sinPagar.has(s.id));
  }
  const canceladas = rows.filter((s) => s.estado === 'cancelada');

  return {
    subastasActivas: activas.length,
    subastasFinalizadas: finalizadas.length,
    totalPujas: rows.reduce((acc, s) => acc + s.total_pujas, 0),
    ingresosTotales: finalizadas.reduce((acc, s) => acc + s.precio_actual, 0),
    subastasCanceladas: canceladas.length,
  };
}

/**
 * Lee la orden de una subasta (a lo sumo una por subasta_id).
 * RLS solo deja leerla al comprador y al vendedor.
 */
async function leerOrdenPorSubasta(supabase: SupabaseClient, subastaId: string): Promise<OrdenRow | null> {
  const { data, error } = await supabase
    .from('ordenes')
    .select('*')
    .eq('subasta_id', subastaId)
    .maybeSingle();

  if (error || !data) return null;
  return data as OrdenRow;
}

/**
 * Orden de una subasta para /ordenes/[id] (vendedor o comprador).
 * En mock mode se deriva de la subasta finalizada.
 */
export async function getOrdenPorSubasta(subastaId: string): Promise<OrdenResumen | null> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    const subasta = getMockSubastaDetalle(subastaId);
    if (!subasta || subasta.estado !== 'finalizada') return null;
    return crearOrdenResumenMock(subasta);
  }

  const orden = await leerOrdenPorSubasta(supabase, subastaId);
  return orden ? mapearOrdenResumen(orden, subastaId) : null;
}

/**
 * Trae el detalle de la orden de una subasta para /mis-ordenes/[id] (comprador).
 * La URL usa el id de la subasta; la orden se busca por subasta_id.
 */
export async function getOrdenDetalle(subastaId: string, compradorId: string): Promise<OrdenDetalle | null> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return getMockOrdenDetalle(subastaId, compradorId);
  }

  const orden = await leerOrdenPorSubasta(supabase, subastaId);
  if (!orden || orden.comprador_id !== compradorId) return null;

  const { data: subastaRaw, error: subastaError } = await supabase
    .from('subastas')
    .select('*')
    .eq('id', subastaId)
    .single();

  if (subastaError || !subastaRaw) return null;
  const subasta = subastaRaw as SubastaRow;

  const { data: productoRaw } = await supabase
    .from('productos')
    .select('*')
    .eq('id', subasta.producto_id)
    .single();

  if (!productoRaw) return null;
  const producto = productoRaw as ProductoRow;

  const { data: vendedorRaw } = await supabase
    .from('perfiles_publicos')
    .select(COLUMNAS_PERFIL)
    .eq('id', subasta.vendedor_id)
    .single();

  if (!vendedorRaw) return null;
  const vendedor = vendedorRaw as PerfilPublico;

  const { data: compradorRaw } = await supabase
    .from('perfiles_publicos')
    .select(COLUMNAS_PERFIL)
    .eq('id', orden.comprador_id)
    .single();

  if (!compradorRaw) return null;
  const comprador = compradorRaw as PerfilPublico;

  const { data: tiendaRaw } = await supabase
    .from('tiendas')
    .select('*')
    .eq('usuario_id', vendedor.id)
    .maybeSingle();

  const tienda = tiendaRaw as TiendaRow | null;

  return mapearOrdenDetalle({ orden, subasta, producto, vendedor, comprador, tienda });
}

/**
 * Resumen de reputación de un usuario (vendedor o comprador).
 * Incluye promedio, total calificaciones, ventas, insignia, verificación y reseñas recientes.
 * Usa la función RPC obtener_reputacion() cuando Supabase está disponible.
 */
export async function getReputacion(usuarioId: string): Promise<ReputacionResumen> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return getMockReputacion(usuarioId);
  }

  // Llamar a la función obtener_reputacion() que calcula todo en el servidor
  // bind: rpc is a class method that reads this.rest.
  const rpcCall = supabase.rpc.bind(supabase) as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

  const { data, error } = await rpcCall('obtener_reputacion', {
    p_usuario_id: usuarioId,
  });

  if (error || !data) {
    // Fallback a mock si la función no existe todavía
    return getMockReputacion(usuarioId);
  }

  const raw = data as Record<string, unknown>;

  return {
    usuarioId: raw.usuarioId as string,
    promedioCalificacion: raw.promedioCalificacion as number | null,
    totalCalificaciones: raw.totalCalificaciones as number,
    totalVentas: raw.totalVentas as number,
    totalCompras: raw.totalCompras as number,
    insignia: raw.insignia as ReputacionResumen['insignia'],
    esVerificado: raw.esVerificado as boolean,
    calificacionesRecientes: ((raw.calificacionesRecientes ?? []) as CalificacionFila[]).map(mapearCalificacion),
  };
}

// La función devuelve cada calificación con los nombres de las columnas.
type CalificacionFila = {
  id: string; orden_id: string; autor_id: string; autor_nombre: string | null; destinatario_id: string;
  puntaje: number; comentario: string | null; producto_titulo: string; creada_en: string;
};

const mapearCalificacion = (c: CalificacionFila): CalificacionItem => ({
  id: c.id, ordenId: c.orden_id, autorId: c.autor_id, autorNombre: c.autor_nombre ?? 'Usuario', destinatarioId: c.destinatario_id,
  puntaje: c.puntaje, comentario: c.comentario, productoTitulo: c.producto_titulo, creadaEn: c.creada_en,
});

// Helper tipado para la tabla calificaciones (cast necesario mientras no se regeneren los tipos)
type CalificacionesQueryHelper = {
  select: (columns: string) => {
    eq: (col: string, val: string) => {
      eq: (col: string, val: string) => {
        maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
      };
    };
  };
};

/**
 * Verifica si el usuario ya calificó una orden específica.
 * Para mostrar/ocultar el formulario de calificación.
 */
export async function yaCalificoOrden(ordenId: string, autorId: string): Promise<boolean> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return false; // En mock mode, siempre permitir calificar
  }

  const calTable = supabase.from('calificaciones') as unknown as CalificacionesQueryHelper;

  const { data } = await calTable
    .select('*')
    .eq('orden_id', ordenId)
    .eq('autor_id', autorId)
    .maybeSingle();

  return !!data;
}

/**
 * Trae las categorías para los filtros del feed.
 */
export async function getCategorias(): Promise<Categoria[]> {
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return CATEGORIAS.map(({ id, nombre, icono, orden }) => ({ id, nombre, icono, orden }));
  }

  const { data, error } = await supabase
    .from('categorias')
    .select('*')
    .order('orden', { ascending: true });

  if (error || !data) {
    return [];
  }

  return data as CategoriaRow[];
}
