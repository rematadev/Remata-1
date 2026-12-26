import type { Simulador } from './types';

export const PROVEEDOR_SIMULADO = 'simulado';

type Rpc = (funcion: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Lo único propio del proveedor de prueba: con una empresa real este archivo no se usa. */
export function simuladorDe(rpc: Rpc, proveedor: string): Simulador | null {
  if (proveedor !== PROVEEDOR_SIMULADO) return null;
  return async (pagoId) => {
    const { data, error } = await rpc('simular_pago', { p_pago_id: pagoId });
    const respuesta = data as { ok?: boolean; error?: string } | null;
    if (!error && respuesta?.ok) return { ok: true };
    console.error('simular_pago falló', error?.message ?? respuesta?.error);
    return { ok: false, error: respuesta?.error ?? 'No pudimos simular el pago.' };
  };
}
