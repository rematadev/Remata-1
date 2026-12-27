import 'server-only';

import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { textoAviso, type DatosAviso, type TipoAviso } from './texto';
import { credencialesTwilio, enviarSms } from './twilio';

export type Falla = 'tomar' | 'cerrar' | 'credenciales';

export type ResultadoAvisos = {
  tomados: number;
  enviados: number;
  reintentos: number;
  rechazados: number;
  fallas: Falla[];
};

type Fila = { id: string; token: string; tipo: TipoAviso; datos: DatosAviso; telefono: string };
// Estas funciones no están en los tipos generados.
type Rpc = (
  fn: 'tomar_avisos_telefono' | 'cerrar_aviso_telefono',
  args:
    | { p_limite: number }
    | { p_id: string; p_token: string; p_resultado: 'enviado' | 'reintentar' | 'rechazado'; p_codigo: string | null },
) => PromiseLike<{ data: unknown; error: unknown }>;

// La base espera 10 s: tandas en paralelo, y pasados 5 s no empieza otra (cada envío corta a los 3 s).
const LOTE = 20;
const TANDA = 5;
const PLAZO_MS = 5_000;
const URL_WEB = 'https://remata.bo';
const SIN_INTENTO = { resultado: 'reintentar', codigo: 'sin_intento' } as const;

/** Toma un lote de avisos pendientes y los manda. Sin credenciales no toma nada. */
export async function enviarAvisosTelefono(): Promise<ResultadoAvisos> {
  const total: ResultadoAvisos = { tomados: 0, enviados: 0, reintentos: 0, rechazados: 0, fallas: [] };
  const credenciales = credencialesTwilio();
  if (!credenciales) return total;

  // Ni teléfono, ni texto, ni el error original: solo el paso.
  const fallo = (paso: Falla) => {
    if (total.fallas.includes(paso)) return;
    total.fallas.push(paso);
    console.error(`avisos por teléfono: falló ${paso}`);
  };

  const inicio = Date.now();
  const admin = createAdminSupabaseClient();
  if (!admin) {
    fallo('tomar');
    return total;
  }
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const lista = await Promise.resolve(rpc('tomar_avisos_telefono', { p_limite: LOTE })).catch(() => null);
  if (!lista || lista.error || !Array.isArray(lista.data)) {
    fallo('tomar');
    return total;
  }
  const filas = lista.data as Fila[];
  total.tomados = filas.length;

  let cortado = false;
  const procesar = async (fila: Fila) => {
    let envio: Awaited<ReturnType<typeof enviarSms>> | typeof SIN_INTENTO = SIN_INTENTO;
    if (!cortado) {
      try {
        envio = await enviarSms(credenciales, fila.telefono, textoAviso(fila, URL_WEB));
      } catch {
        envio = { resultado: 'rechazado', codigo: 'texto' };
      }
    }
    if (envio.resultado === 'credenciales') {
      cortado = true;
      fallo('credenciales');
      envio = SIN_INTENTO;
    }
    if (envio.resultado === 'enviado') total.enviados += 1;
    else if (envio.resultado === 'reintentar') total.reintentos += 1;
    else total.rechazados += 1;

    const cierre = await Promise.resolve(rpc('cerrar_aviso_telefono', {
      p_id: fila.id,
      p_token: fila.token,
      p_resultado: envio.resultado,
      p_codigo: 'codigo' in envio ? envio.codigo : null,
    })).catch(() => null);
    if (!cierre || cierre.error) fallo('cerrar');
  };

  for (let i = 0; i < filas.length; i += TANDA) {
    if (Date.now() - inicio >= PLAZO_MS) cortado = true;
    await Promise.all(filas.slice(i, i + TANDA).map(procesar));
  }
  return total;
}
