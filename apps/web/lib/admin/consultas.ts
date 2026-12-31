import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type Cuenta = { id: string; nombre: string; usuario: string | null; estado: string };
type Evento = { actor_id: string; objetivo_id: string; objetivo_tipo: string; accion: string; motivo: string; creado_en: string };
export type LiveConTags = { live_id: string; titulo: string; vendedor: string; tags: { clave: string; tag: string }[] };
export type CierreFallido = {
  subasta_id: string; titulo: string; codigo: string; restriccion: string | null;
  intentos: number; ultimo_intento_en: string; proximo_intento_en: string;
};
type Respuesta = { ok: boolean; error?: string };
type Resultado<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type Consulta = {
  (nombre: 'es_admin_remata'): Resultado<boolean>;
  (nombre: 'buscar_cuentas_admin', args: { p_busqueda: string }): Resultado<Cuenta[]>;
  (nombre: 'historial_admin'): Resultado<Evento[]>;
  (nombre: 'listar_cierres_fallidos_admin'): Resultado<Respuesta & { cierres?: CierreFallido[] }>;
  (nombre: 'listar_tags_admin'): Resultado<Respuesta & { lives?: LiveConTags[] }>;
  (nombre: 'quitar_tag_live', args: { p_live_id: string; p_clave: string }): Resultado<Respuesta>;
};

export async function consultasAdmin() {
  const db = await createServerSupabaseClient();
  if (!db) return null;
  const consultar = db.rpc.bind(db) as Consulta;
  const acceso = await consultar('es_admin_remata');
  if (acceso.error) throw new Error('No pudimos comprobar el permiso de administración.');
  if (acceso.data !== true) return null;
  return {
    cuentas: (texto: string) => consultar('buscar_cuentas_admin', { p_busqueda: texto }),
    historial: () => consultar('historial_admin'),
    cierres: () => consultar('listar_cierres_fallidos_admin'),
    tags: () => consultar('listar_tags_admin'),
    quitarTag: (liveId: string, clave: string) => consultar('quitar_tag_live', { p_live_id: liveId, p_clave: clave }),
  };
}
