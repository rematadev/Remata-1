import { createHash, timingSafeEqual } from 'node:crypto';
import { enviarAvisosTelefono } from '@/lib/avisos-telefono/enviar';

// La llama la base (pg_net) cuando hay avisos pendientes para mandar por SMS.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LARGO_MINIMO = 32;
const SIN_CACHE = { 'cache-control': 'no-store' };

const digerir = (valor: string) => createHash('sha256').update(valor).digest();

function autorizado(cabecera: string | null) {
  const secreto = process.env.AVISOS_TELEFONO_SECRET;
  if (!secreto || secreto.length < LARGO_MINIMO) return false;
  // Sobre los hashes: mismo largo siempre, sin revelar el del secreto.
  return timingSafeEqual(digerir(cabecera ?? ''), digerir(`Bearer ${secreto}`));
}

export async function POST(request: Request) {
  if (!autorizado(request.headers.get('authorization'))) {
    return new Response(null, { status: 401, headers: SIN_CACHE });
  }
  const resultado = await enviarAvisosTelefono();
  return Response.json(resultado, { status: resultado.fallas.length ? 503 : 200, headers: SIN_CACHE });
}
