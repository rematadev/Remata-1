import { createHash, timingSafeEqual } from 'node:crypto';
import { limpiarFotosPrivadas } from '@/lib/limpieza-fotos/limpiar';

// La llama la base (pg_net) para borrar los carnets y selfies ya revisados y las fotos de órdenes y apelaciones sin usar.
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
  const resultado = await limpiarFotosPrivadas();
  return Response.json(resultado, { status: resultado.fallas.length ? 503 : 200, headers: SIN_CACHE });
}
