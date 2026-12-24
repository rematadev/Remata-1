import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import { MOCK_ORDENES_LIVE } from '@/lib/mocks/data';
import { mockPermitido } from './mock-permitido';
import type { OrdenLive } from './types';

type Tables = Database['public']['Tables'];
type OrdenRow = Tables['ordenes']['Row'];
type ProductoRow = Tables['productos']['Row'];
type PerfilPublico = Pick<Database['public']['Views']['perfiles_publicos']['Row'], 'id' | 'nombre_completo'>;
type TiendaRow = Tables['tiendas']['Row'];
type SupabaseClient = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;

export type RolOrden = 'comprador' | 'vendedor';

const ERROR_ORDEN = 'No pudimos cargar la orden.';

// Una orden pagada no se oculta aunque el producto o un perfil ya no se puedan leer.
async function hidratar(supabase: SupabaseClient, ordenes: OrdenRow[]): Promise<OrdenLive[]> {
  if (ordenes.length === 0) return [];
  const personas = [...new Set(ordenes.flatMap((o) => [o.vendedor_id, o.comprador_id]))];

  const [{ data: productos }, { data: perfiles }, { data: tiendas }] = await Promise.all([
    supabase.from('productos').select('*').in('id', ordenes.map((o) => o.producto_id)),
    supabase.from('perfiles_publicos').select('id, nombre_completo').in('id', personas),
    supabase.from('tiendas').select('*').in('usuario_id', personas),
  ]);

  const productoPorId = new Map(((productos ?? []) as ProductoRow[]).map((p) => [p.id, p]));
  const nombrePorId = new Map(((perfiles ?? []) as PerfilPublico[]).map((p) => [p.id, p.nombre_completo]));
  const slugPorId = new Map(((tiendas ?? []) as TiendaRow[]).map((t) => [t.usuario_id, t.slug]));

  return ordenes.map((orden) => {
    const producto = productoPorId.get(orden.producto_id);
    const foto = Array.isArray(producto?.fotos) ? producto.fotos[0] : null;

    return {
      id: orden.id,
      estado: orden.estado,
      monto: orden.monto,
      comision: orden.comision,
      moneda: orden.moneda,
      creadaEn: orden.created_at,
      producto: {
        titulo: producto?.titulo ?? 'Producto',
        descripcion: producto?.descripcion ?? '',
        condicion: producto?.condicion ?? null,
        foto: typeof foto === 'string' ? foto : null,
      },
      vendedor: {
        id: orden.vendedor_id,
        nombreCompleto: nombrePorId.get(orden.vendedor_id) ?? 'Vendedor',
        tiendaSlug: slugPorId.get(orden.vendedor_id) ?? null,
      },
      comprador: {
        id: orden.comprador_id,
        nombreCompleto: nombrePorId.get(orden.comprador_id) ?? 'Comprador',
      },
    };
  });
}

/** Órdenes de ventas en lives donde el usuario es comprador o vendedor; null si no se pudieron leer. */
export async function getOrdenesLive(usuarioId: string, rol: RolOrden): Promise<OrdenLive[] | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return mockPermitido() ? MOCK_ORDENES_LIVE.filter((o) => o[rol].id === usuarioId) : null;

  const { data, error } = await supabase
    .from('ordenes')
    .select('*')
    .eq(rol === 'comprador' ? 'comprador_id' : 'vendedor_id', usuarioId)
    .is('subasta_id', null)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('No se pudieron leer las órdenes de lives', { usuarioId, error });
    return null;
  }

  return hidratar(supabase, (data ?? []) as OrdenRow[]);
}

/** Una orden de live por id; null si no existe o el usuario no es parte. Lanza si no se pudo leer. */
export async function getOrdenLive(ordenId: string, usuarioId: string): Promise<OrdenLive | null> {
  const esParte = (vendedorId: string, compradorId: string) => usuarioId === vendedorId || usuarioId === compradorId;
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    if (!mockPermitido()) throw new Error(ERROR_ORDEN);
    return MOCK_ORDENES_LIVE.find((o) => o.id === ordenId && esParte(o.vendedor.id, o.comprador.id)) ?? null;
  }

  const { data, error } = await supabase.from('ordenes').select('*').eq('id', ordenId).maybeSingle();
  // 22P02: el id de la URL no es un uuid, así que la orden no existe.
  if (error && error.code !== '22P02') {
    console.error('No se pudo leer la orden de live', { ordenId, error });
    throw new Error(ERROR_ORDEN);
  }
  const orden = data as OrdenRow | null;
  if (!orden || orden.subasta_id !== null || !esParte(orden.vendedor_id, orden.comprador_id)) return null;

  return (await hidratar(supabase, [orden]))[0] ?? null;
}
