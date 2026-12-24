import { createHash, timingSafeEqual } from 'node:crypto';
import { limpiarCanalesFinalizados } from '@/lib/lives/canales';

// La llama la base (pg_net) para cortar el video de los lives finalizados.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LARGO_MINIMO = 32;
const SIN_CACHE = { 'cache-control': 'no-store' };

const digerir = (valor: string) => createHash('sha256').update(valor).digest();

function autorizado(cabecera: string | null) {
  const secreto = process.env.LIVES_LIMPIEZA_SECRET;
  if (!secreto || secreto.length < LARGO_MINIMO) return false;
  // Sobre los hashes: mismo largo siempre, sin revelar el del secreto.
  return timingSafeEqual(digerir(cabecera ?? ''), digerir(`Bearer ${secreto}`));
}

export async function POST(request: Request) {
  if (!autorizado(request.headers.get('authorization'))) {
    return new Response(null, { status: 401, headers: SIN_CACHE });
  }
  const { ok, limpiados, pendientes } = await limpiarCanalesFinalizados();
  return Response.json({ limpiados, pendientes }, { status: ok ? 200 : 503, headers: SIN_CACHE });
}
