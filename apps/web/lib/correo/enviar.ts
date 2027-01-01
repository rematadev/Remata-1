import 'server-only';

import { createTransport } from 'nodemailer';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

// La cuenta de Gmail de Remata y su contraseña de aplicación. Sin las dos no se pide ni se manda ningún correo.
const credenciales = () => {
  const user = process.env.CORREO_USUARIO?.trim();
  // Google la muestra en grupos de cuatro: con o sin espacios es la misma.
  const pass = process.env.CORREO_CLAVE?.replace(/\s/g, '');
  return user && pass ? { user, pass } : null;
};

export const correoActivo = () => credenciales() !== null;

type Rpc = (fn: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
const LOTE = 10;
const ESPERA_MS = 8_000;

/** Avisa a quienes ya tienen respuesta a su apelación. Sin credenciales no toma nada. Repetible. */
export async function avisarApelaciones(web: string): Promise<{ enviados: number; falla: boolean }> {
  const auth = credenciales();
  if (!auth) return { enviados: 0, falla: false };
  // Ni la dirección ni el error original: solo el paso.
  const fallo = (paso: string) => {
    console.error(`correos de apelaciones: falló ${paso}`);
    return { enviados, falla: true };
  };
  let enviados = 0;
  const admin = createAdminSupabaseClient();
  if (!admin) return fallo('conectar');
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const lista = await Promise.resolve(rpc('tomar_correos_apelacion', { p_limite: LOTE })).catch(() => null);
  if (!lista || lista.error || !Array.isArray(lista.data)) return fallo('tomar');

  const gmail = createTransport({
    service: 'gmail', auth, connectionTimeout: ESPERA_MS, greetingTimeout: ESPERA_MS, socketTimeout: ESPERA_MS,
  });
  const resultados = await Promise.allSettled((lista.data as { id: string; correo: string }[]).map(async ({ id, correo }) => {
    // Sin la respuesta ni el motivo: el correo pudo estar mal escrito y llegarle a otra persona.
    await gmail.sendMail({
      from: { name: 'Remata', address: auth.user },
      to: { name: '', address: correo },
      subject: 'Remata respondió tu apelación',
      text: `Ya está la respuesta a tu apelación.\n\nEntrá a Remata para leerla:\n${web}/auth/cuenta-restringida\n\nSi no mandaste ninguna apelación, no hagas caso de este correo.`,
    });
    enviados += 1;
    const { error } = await rpc('confirmar_correo_apelacion', { p_id: id });
    if (error) throw new Error('confirmar');
  }));
  gmail.close();
  return resultados.some((r) => r.status === 'rejected') ? fallo('enviar') : { enviados, falla: false };
}
