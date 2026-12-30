import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { SupabasePublicClient } from '@/lib/supabase/server';

type Cliente = { auth: Pick<SupabasePublicClient['auth'], 'getClaims' | 'refreshSession'> };

// Solo desde el servidor, después de verificar el segundo paso. Nunca aceptar
// el id de sesión de un formulario: se toma de los claims verificados por Auth.
export async function aprobarSesionLogin(client: Cliente, userId: string): Promise<boolean> {
  const admin = createAdminSupabaseClient();
  if (!admin) return false;
  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims || claims.sub !== userId || !claims.session_id || claims.role !== 'remata_pendiente') {
    return false;
  }
  const aprobacion = await admin.rpc('aprobar_sesion_login', {
    p_usuario_id: userId, p_sesion_id: claims.session_id,
  });
  if (aprobacion.error || aprobacion.data !== true) return false;

  // El hook emite el rol de aplicación solo al renovar la sesión aprobada.
  const renovacion = await client.auth.refreshSession();
  const token = renovacion.data.session?.access_token;
  if (renovacion.error || !token) return false;
  const actual = await client.auth.getClaims(token);
  const nuevos = actual.data?.claims;
  return !actual.error && nuevos?.sub === userId && nuevos.session_id === claims.session_id && nuevos.role === 'authenticated';
}
