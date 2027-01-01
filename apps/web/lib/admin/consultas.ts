import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { leerNiveles } from './niveles';
import type { Nivel } from './secciones';

type Cuenta = { id: string; nombre: string; usuario: string | null; estado: string };
type Evento = { actor_id: string; objetivo_id: string; objetivo_tipo: string; accion: string; motivo: string; creado_en: string };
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
  (nombre: 'historial_admin'): Resultado<Evento[]>;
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
    historial: () => consultar('historial_admin'),
    cierres: () => consultar('listar_cierres_fallidos_admin'),
    tags: () => consultar('listar_tags_admin'),
    quitarTag: (liveId: string, clave: string) => consultar('quitar_tag_live', { p_live_id: liveId, p_clave: clave }),
    equipo: () => consultar('equipo_admin'),
    buscarParaEquipo: (usuario: string) => consultar('buscar_para_equipo', { p_usuario: usuario }),
    guardarEnEquipo: (id: string, niveles: Nivel[], motivo: string) =>
      consultar('guardar_en_equipo', { p_usuario_id: id, p_niveles: niveles, p_motivo: motivo }),
    quitarDelEquipo: (id: string, motivo: string) =>
      consultar('quitar_del_equipo', { p_usuario_id: id, p_motivo: motivo }),
  };
}
