import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ClientePagos } from './base';
import type { Devolucion } from './types';

async function cliente() {
  return (await createServerSupabaseClient()) as unknown as ClientePagos | null;
}

export async function pagosActivos(): Promise<boolean> {
  const supabase = await cliente();
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('pagos_activos');
  if (error) console.error('pagos_activos falló', error.message);
  return data === true;
}

/** Pagos tardíos que se devuelven o ya se devolvieron. */
export async function getDevoluciones(userId: string): Promise<Devolucion[]> {
  const supabase = await cliente();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('pagos')
    .select('id, producto_id, monto, moneda, estado')
    .eq('comprador_id', userId)
    .in('estado', ['a_devolver', 'devuelto'])
    .order('created_at', { ascending: false })
    .limit(10);
  if (error) {
    console.error('no se pudieron leer las devoluciones', error.message);
    return [];
  }
  const filas = (data ?? []) as { id: string; producto_id: string; monto: number | string; moneda: string; estado: Devolucion['estado'] }[];
  if (!filas.length) return [];
  // Un producto vendido a otra persona puede no ser visible: la devolución se avisa igual.
  const productos = await supabase.from('productos').select('id, titulo').in('id', filas.map((f) => f.producto_id));
  const titulos = new Map(((productos.data ?? []) as { id: string; titulo: string }[]).map((p) => [p.id, p.titulo]));
  return filas.map((f) => ({
    pagoId: f.id, titulo: titulos.get(f.producto_id) ?? 'tu compra', monto: Number(f.monto), moneda: f.moneda, estado: f.estado,
  }));
}
