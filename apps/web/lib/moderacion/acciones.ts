import { conLimite } from '@/lib/lives/feed/con-limite';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type Accion = {
  tipo: 'ocultar' | 'restaurar' | 'cancelar' | 'cortar' | 'mensaje' | 'sacar' | 'revisar' | 'banear' | 'reactivar' | 'tag'
    | 'silenciar' | 'levantar'
    | 'quitarFoto' | 'corregirNombre' | 'ocultarTienda' | 'mostrarTienda' | 'ocultarCalificacion' | 'mostrarCalificacion';
  id: string;
  /** Lo demás que pide la función. */
  datos?: Record<string, unknown>;
  /** El tag a quitar del live `id`. */
  clave?: string;
};
export type Resultado = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

const SIN_SABER = 'No sabemos si llegó. Actualizamos la pantalla: revisala antes de volver a intentar.';
const ERRORES: Record<string, string> = {
  NO_AUTORIZADO: 'No podés hacer esto. Revisá que sigas teniendo el permiso.',
  MOTIVO_INVALIDO: 'Escribí un motivo de 1 a 500 caracteres.',
  NO_ENCONTRADA: 'Ya no lo encontramos. Revisá la lista.',
  CON_VENTA: 'Ya tiene una venta o una reserva: no se cambia.',
  ESTADO_INVALIDO: 'Cambió mientras tanto y ya no se puede. Revisá cómo quedó.',
  ES_PROPIA: 'No podés actuar sobre lo tuyo: lo tiene que hacer otra persona del equipo.',
  ES_DEL_EQUIPO: 'Es de alguien del equipo: solo el Dueño puede actuar.',
  LIVE_NO_ENCONTRADO: 'Ya no lo encontramos. Revisá la lista.',
  ALCANCE_INVALIDO: 'Elegí por cuánto tiempo.',
  ES_VENDEDORA: 'Es su propio live: para eso cortá el live.',
  NO_ESCRIBIO: 'Esa persona no escribió en este live.',
  YA_SILENCIADA: 'Ya está silenciada. Volvé a la lista para ver hasta cuándo.',
  SIN_FOTO: 'Ya no tiene foto.',
  NOMBRE_INVALIDO: 'Nombre y apellido: de 2 a 40 letras.',
  SIN_CAMBIOS: 'Es el mismo nombre.',
  YA_OCULTA: 'Ya está oculta.',
  SIN_COMENTARIO: 'Esta calificación no tiene comentario.',
};

const LLAMADAS: Record<Accion['tipo'], [string, (id: string, clave?: string) => Record<string, string | undefined>]> = {
  ocultar: ['ocultar_subasta', (id) => ({ p_subasta_id: id })],
  restaurar: ['restaurar_subasta', (id) => ({ p_subasta_id: id })],
  cancelar: ['cancelar_subasta_admin', (id) => ({ p_subasta_id: id })],
  cortar: ['cortar_live_admin', (id) => ({ p_live_id: id })],
  mensaje: ['ocultar_mensaje_live_admin', (id) => ({ p_mensaje_id: id })],
  sacar: ['sacar_producto_live_admin', (id) => ({ p_live_producto_id: id })],
  revisar: ['moderar_cuenta', (id) => ({ p_usuario: id, p_accion: 'en_revision' })],
  banear: ['moderar_cuenta', (id) => ({ p_usuario: id, p_accion: 'baneada' })],
  reactivar: ['moderar_cuenta', (id) => ({ p_usuario: id, p_accion: 'reactivar' })],
  tag: ['quitar_tag_live', (id, clave) => ({ p_live_id: id, p_clave: clave })],
  silenciar: ['silenciar_chat_admin', (id) => ({ p_live_id: id })],
  levantar: ['levantar_silencio_admin', (id) => ({ p_silencio_id: id })],
  quitarFoto: ['quitar_foto_perfil_admin', (id) => ({ p_usuario_id: id })],
  corregirNombre: ['corregir_nombre_admin', (id) => ({ p_usuario_id: id })],
  ocultarTienda: ['ocultar_tienda_admin', (id) => ({ p_usuario_id: id })],
  mostrarTienda: ['mostrar_tienda_admin', (id) => ({ p_usuario_id: id })],
  ocultarCalificacion: ['ocultar_calificacion_admin', (id) => ({ p_calificacion_id: id })],
  mostrarCalificacion: ['mostrar_calificacion_admin', (id) => ({ p_calificacion_id: id })],
};

type Rpc = (funcion: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

/** Consulta desde el navegador. Lanza si no hubo respuesta; la base comprueba el permiso. */
export async function consultar(funcion: string, args: Record<string, unknown>): Promise<unknown> {
  const db = createBrowserSupabaseClient();
  if (!db) throw new Error('sin base de datos');
  const { data, error } = await conLimite(Promise.resolve((db.rpc.bind(db) as unknown as Rpc)(funcion, args)));
  if (error) throw error;
  return data;
}

export async function ejecutar({ tipo, id, clave, datos }: Accion, motivo: string): Promise<Resultado> {
  const [funcion, args] = LLAMADAS[tipo];
  try {
    const data = await consultar(funcion, { ...args(id, clave), ...datos, p_motivo: motivo });
    // moderar_cuenta solo contesta sí o no.
    if (funcion === 'moderar_cuenta') {
      if (data === true) return { ok: true, data: {} };
      if (data === false) return { ok: false, error: 'No se hizo el cambio. La cuenta o tu permiso pudieron cambiar: revisá cómo quedó.' };
    } else {
      const r = data as { ok?: boolean; codigo?: string } | null;
      if (r?.ok) return { ok: true, data: r as Record<string, unknown> };
      if (r?.codigo && ERRORES[r.codigo]) return { ok: false, error: ERRORES[r.codigo] };
    }
  } catch {
    console.error('moderación: la acción no se confirmó', { tipo });
  }
  return { ok: false, error: SIN_SABER };
}
