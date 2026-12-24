'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { EntregaActionState } from './action-state';
import { interpretarRespuestaEntrega } from './respuesta';
import { confirmarEntregaSchema, proponerEntregaSchema } from './schemas';

const SIN_SUPABASE = 'No hay conexión con Supabase en este entorno.';

type RpcCall = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

function campo(formData: FormData, nombre: string): string | undefined {
  const valor = formData.get(nombre);
  return typeof valor === 'string' && valor !== '' ? valor : undefined;
}

function revalidarOrden(ordenId: string, subastaId: string | undefined) {
  if (!subastaId) {
    revalidatePath(`/ordenes/live/${ordenId}`);
    return;
  }
  revalidatePath(`/ordenes/${subastaId}`);
  revalidatePath(`/mis-ordenes/${subastaId}`);
}

/** Server Action: el comprador propone (o cualquiera de las partes contrapropone) la entrega. */
export async function proponerEntrega(
  _previousState: EntregaActionState,
  formData: FormData,
): Promise<EntregaActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { status: 'error', message: SIN_SUPABASE };

  const parsed = proponerEntregaSchema.safeParse({
    ordenId: campo(formData, 'ordenId') ?? '',
    subastaId: campo(formData, 'subastaId'),
    modalidad: campo(formData, 'modalidad'),
    direccion: campo(formData, 'direccion'),
    horario: campo(formData, 'horario') ?? '',
  });

  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Revisá los datos de la propuesta.' };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) return { status: 'error', message: 'Necesitás iniciar sesión.' };

  // Mismo cast que procesar_puja: los tipos manuales no infieren Args. bind: rpc usa this.rest.
  const rpcCall = supabase.rpc.bind(supabase) as unknown as RpcCall;
  const { ordenId, subastaId, modalidad, direccion, horario } = parsed.data;

  // La RPC identifica a la parte con auth.uid(); nunca se envía un id de usuario.
  const { data, error } = await rpcCall('proponer_entrega', {
    p_orden_id: ordenId,
    p_modalidad: modalidad ?? null,
    p_direccion: direccion || null,
    p_horario: horario,
  });

  const resultado = interpretarRespuestaEntrega(data, error, 'No pudimos guardar la propuesta. Intentá de nuevo.');
  if (!resultado.ok) return { status: 'error', message: resultado.message };

  revalidarOrden(ordenId, subastaId);
  return { status: 'success', message: 'Propuesta enviada. Falta que la otra parte confirme.' };
}

/** Server Action: la parte que no propuso confirma el horario. */
export async function confirmarEntrega(
  _previousState: EntregaActionState,
  formData: FormData,
): Promise<EntregaActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { status: 'error', message: SIN_SUPABASE };

  const parsed = confirmarEntregaSchema.safeParse({
    ordenId: campo(formData, 'ordenId') ?? '',
    subastaId: campo(formData, 'subastaId'),
    revision: campo(formData, 'revision'),
  });

  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Orden inválida.' };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) return { status: 'error', message: 'Necesitás iniciar sesión.' };

  const rpcCall = supabase.rpc.bind(supabase) as unknown as RpcCall;
  const { data, error } = await rpcCall('confirmar_entrega', {
    p_orden_id: parsed.data.ordenId,
    p_revision: parsed.data.revision,
  });

  const resultado = interpretarRespuestaEntrega(data, error, 'No pudimos confirmar el horario. Intentá de nuevo.');
  if (!resultado.ok) return { status: 'error', message: resultado.message };

  revalidarOrden(parsed.data.ordenId, parsed.data.subastaId);
  return { status: 'success', message: 'Horario confirmado por ambas partes.' };
}
