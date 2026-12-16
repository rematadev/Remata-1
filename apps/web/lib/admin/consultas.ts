import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type Cuenta = { id: string; nombre: string; usuario: string | null; estado: string };
type Evento = { actor_id: string; objetivo_id: string; objetivo_tipo: string; accion: string; motivo: string; creado_en: string };
type Resultado<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type Consulta = {
  (nombre: 'es_admin_remata'): Resultado<boolean>;
  (nombre: 'buscar_cuentas_admin', args: { p_busqueda: string }): Resultado<Cuenta[]>;
  (nombre: 'historial_admin'): Resultado<Evento[]>;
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
  };
}
