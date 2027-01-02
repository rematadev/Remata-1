import { createHash, timingSafeEqual } from 'node:crypto';
import { avisarApelaciones } from '@/lib/correo/enviar';
import { limpiarFotosPrivadas } from '@/lib/limpieza-fotos/limpiar';
import { procesarFotosRetiradas } from '@/lib/limpieza-fotos/retiradas';

// La llama la base (pg_net) para borrar los carnets y selfies ya revisados y las fotos de órdenes y apelaciones sin usar,
// para guardar en privado las fotos que Remata retiró y para mandar los correos de apelaciones respondidas.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LARGO_MINIMO = 32;
const SIN_CACHE = { 'cache-control': 'no-store' };

const digerir = (valor: string) => createHash('sha256').update(valor).digest();

function autorizado(cabecera: string | null) {
  const secreto = process.env.PAGOS_LIMPIEZA_SECRET;
  if (!secreto || secreto.length < LARGO_MINIMO) return false;
  // Sobre los hashes: mismo largo siempre, sin revelar el del secreto.
  return timingSafeEqual(digerir(cabecera ?? ''), digerir(`Bearer ${secreto}`));
}

export async function POST(request: Request) {
  if (!autorizado(request.headers.get('authorization'))) {
    return new Response(null, { status: 401, headers: SIN_CACHE });
  }
  const [resultado, retiradas, correos] = await Promise.all([
    limpiarFotosPrivadas(),
    procesarFotosRetiradas(),
    avisarApelaciones(new URL(request.url).origin).catch(() => ({ enviados: 0, falla: true })),
  ]);
  const falla = resultado.fallas.length || retiradas.falla || correos.falla;
  return Response.json({ ...resultado, retiradas, correos }, { status: falla ? 503 : 200, headers: SIN_CACHE });
}
