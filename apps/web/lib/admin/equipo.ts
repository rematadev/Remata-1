'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { consultasAdmin, type Encontrado } from './consultas';
import type { Nivel } from './secciones';

const SIN_SABER = 'No sabemos si se guardó. Actualizamos la lista: revisala antes de volver a intentar.';
const SIN_BUSQUEDA = 'No pudimos buscar. Intentá de nuevo.';
const ERRORES: Record<string, string> = {
  NO_AUTORIZADO: 'No podés hacer esto. Revisá que sigas siendo Dueño.',
  NO_ENCONTRADA: 'No encontramos esa cuenta. Revisá la lista.',
  NIVELES_INVALIDOS: 'Elegí Dueño solo, o Moderador de Remata y Pagos y soporte.',
  MOTIVO_INVALIDO: 'Escribí un motivo de 1 a 500 caracteres.',
  ULTIMO_DUENO: 'Tiene que quedar al menos un Dueño. Nombrá otro antes.',
  CUENTA_RESTRINGIDA: 'Esa cuenta está suspendida o en revisión: primero hay que reactivarla.',
};
const uuid = z.string().uuid();

type Hecho = { ok: true } | { ok: false; error: string };
type Admin = NonNullable<Awaited<ReturnType<typeof consultasAdmin>>>;

async function cambiar(usuarioId: string, pedir: (admin: Admin) => ReturnType<Admin['quitarDelEquipo']>): Promise<Hecho> {
  if (!uuid.safeParse(usuarioId).success) return { ok: false, error: ERRORES.NO_ENCONTRADA };
  try {
    const admin = await consultasAdmin();
    if (!admin) return { ok: false, error: ERRORES.NO_AUTORIZADO };
    const { data, error } = await pedir(admin);
    // Con cualquier respuesta: la lista puede haber quedado vieja.
    revalidatePath('/admin/equipo');
    if (!error && data?.ok) return { ok: true };
    if (!error && data?.codigo && ERRORES[data.codigo]) return { ok: false, error: ERRORES[data.codigo] };
  } catch {
    revalidatePath('/admin/equipo');
  }
  console.error('admin: el cambio de equipo falló');
  return { ok: false, error: SIN_SABER };
}

export async function guardarEnEquipo(usuarioId: string, niveles: Nivel[], motivo: string): Promise<Hecho> {
  return cambiar(usuarioId, (admin) => admin.guardarEnEquipo(usuarioId, niveles, motivo));
}

export async function quitarDelEquipo(usuarioId: string, motivo: string): Promise<Hecho> {
  return cambiar(usuarioId, (admin) => admin.quitarDelEquipo(usuarioId, motivo));
}

export async function buscarParaEquipo(usuario: string): Promise<{ ok: true; usuarios: Encontrado[] } | { ok: false; error: string }> {
  try {
    const admin = await consultasAdmin();
    if (!admin) return { ok: false, error: ERRORES.NO_AUTORIZADO };
    const { data, error } = await admin.buscarParaEquipo(usuario.slice(0, 40));
    if (!error && data?.ok) return { ok: true, usuarios: data.usuarios ?? [] };
  } catch {
    // Se trata igual que una respuesta vacía.
  }
  console.error('admin: buscar_para_equipo falló');
  return { ok: false, error: SIN_BUSQUEDA };
}
