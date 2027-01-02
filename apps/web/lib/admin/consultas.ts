import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { leerNiveles } from './niveles';
import type { Nivel } from './secciones';

type Cuenta = { id: string; nombre: string; usuario: string | null; estado: string };
type Evento = import('@/components/admin/historial').Evento;
type EnRevision = { id: string; nombre: string | null; usuario: string | null; motivo: string | null; desde: string };
export type FilaApelacion = {
  id: string; nombre: string | null; usuario: string | null; decision: string; estado: string;
  creado_en: string; respondida_en: string | null;
};
export type TiendaPorRevisar = {
  usuario_id: string; nombre: string | null; slug: string; slug_anterior: string; motivo: string; desde: string;
};
type Persona = { id: string; nombre: string | null; usuario: string | null };
export type LiveConTags = { live_id: string; titulo: string; vendedor: string; tags: { clave: string; tag: string }[] };
export type CierreFallido = {
  subasta_id: string; titulo: string; codigo: string; restriccion: string | null;
  intentos: number; ultimo_intento_en: string; proximo_intento_en: string;
};
export type Miembro = {
  id: string; nombre: string | null; usuario: string | null; niveles: Nivel[]; desde: string; restringida: boolean;
};
export type Encontrado = { id: string; nombre: string | null; usuario: string | null; en_equipo: boolean };
type Respuesta = { ok: boolean; codigo?: string; error?: string };
type Resultado<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type Consulta = {
  (nombre: 'equipo_admin'): Resultado<Respuesta & { equipo?: Miembro[] }>;
  (nombre: 'buscar_para_equipo', args: { p_usuario: string }): Resultado<Respuesta & { usuarios?: Encontrado[] }>;
  (nombre: 'guardar_en_equipo', args: { p_usuario_id: string; p_niveles: Nivel[]; p_motivo: string }): Resultado<Respuesta>;
  (nombre: 'quitar_del_equipo', args: { p_usuario_id: string; p_motivo: string }): Resultado<Respuesta>;
  (nombre: 'buscar_cuentas_admin', args: { p_busqueda: string }): Resultado<Cuenta[]>;
  (nombre: 'historial_admin', args: Record<string, unknown>): Resultado<Evento[]>;
  (nombre: 'personas_historial_admin'): Resultado<Respuesta & { personas?: Persona[] }>;
  (nombre: 'cuentas_en_revision_admin'): Resultado<Respuesta & { cuentas?: EnRevision[] }>;
  (nombre: 'apelaciones_admin', args: { p_respondidas: boolean }): Resultado<Respuesta & { apelaciones?: FilaApelacion[] }>;
  (nombre: 'apelacion_admin', args: { p_id: string }): Resultado<Respuesta & { apelacion?: import('@/components/admin/apelaciones').Apelacion }>;
  (nombre: 'denuncias_admin', args: { p_resueltas: boolean }): Resultado<Respuesta & { denuncias?: import('@/components/admin/denuncias').FilaDenuncia[] }>;
  (nombre: 'denuncia_admin', args: { p_tipo: string; p_objetivo_id: string; p_resolucion_id: string | null }):
    Resultado<Respuesta & { denuncia?: import('@/components/admin/denuncias').Denuncia; resolucion_id?: string | null }>;
  (nombre: 'cuenta_admin', args: { p_usuario_id: string }): Resultado<Respuesta>;
  (nombre: 'calificaciones_admin', args: { p_usuario_id: string }): Resultado<Respuesta & import('@/components/admin/perfil-publico').Recibidas>;
  (nombre: 'tiendas_por_revisar_admin'): Resultado<Respuesta & { tiendas?: TiendaPorRevisar[] }>;
  (nombre: 'publicaciones_admin', args: { p_busqueda: string | null; p_estado: string | null; p_usuario_id: string | null }): Resultado<Respuesta & { publicaciones?: unknown[] }>;
  (nombre: 'listar_cierres_fallidos_admin'): Resultado<Respuesta & { cierres?: CierreFallido[] }>;
  (nombre: 'listar_tags_admin'): Resultado<Respuesta & { lives?: LiveConTags[] }>;
  (nombre: 'quitar_tag_live', args: { p_live_id: string; p_clave: string }): Resultado<Respuesta>;
};

export async function consultasAdmin() {
  const db = await createServerSupabaseClient();
  if (!db) return null;
  const consultar = db.rpc.bind(db) as Consulta;
  // La base comprueba el nivel de cada consulta.
  if (!(await leerNiveles()).length) return null;
  return {
    cuentas: (texto: string) => consultar('buscar_cuentas_admin', { p_busqueda: texto }),
    historial: (filtros: Record<string, unknown> = {}) => consultar('historial_admin', filtros),
    personasHistorial: () => consultar('personas_historial_admin'),
    cuentasEnRevision: () => consultar('cuentas_en_revision_admin'),
    cuenta: (id: string) => consultar('cuenta_admin', { p_usuario_id: id }),
    calificaciones: (id: string) => consultar('calificaciones_admin', { p_usuario_id: id }),
    tiendasPorRevisar: () => consultar('tiendas_por_revisar_admin'),
    apelaciones: (respondidas: boolean) => consultar('apelaciones_admin', { p_respondidas: respondidas }),
    apelacion: (id: string) => consultar('apelacion_admin', { p_id: id }),
    denuncias: (resueltas: boolean) => consultar('denuncias_admin', { p_resueltas: resueltas }),
    denuncia: (tipo: string, id: string, resolucion: string | null) =>
      consultar('denuncia_admin', { p_tipo: tipo, p_objetivo_id: id, p_resolucion_id: resolucion }),
    publicaciones: (busqueda: string | null, estado: string | null, usuario: string | null) =>
      consultar('publicaciones_admin', { p_busqueda: busqueda, p_estado: estado, p_usuario_id: usuario }),
    cierres: () => consultar('listar_cierres_fallidos_admin'),
    tags: () => consultar('listar_tags_admin'),
    equipo: () => consultar('equipo_admin'),
    buscarParaEquipo: (usuario: string) => consultar('buscar_para_equipo', { p_usuario: usuario }),
    guardarEnEquipo: (id: string, niveles: Nivel[], motivo: string) =>
      consultar('guardar_en_equipo', { p_usuario_id: id, p_niveles: niveles, p_motivo: motivo }),
    quitarDelEquipo: (id: string, motivo: string) =>
      consultar('quitar_del_equipo', { p_usuario_id: id, p_motivo: motivo }),
  };
}
