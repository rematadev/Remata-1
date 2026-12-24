import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** Hora del servidor para las cuentas regresivas: el reloj del teléfono puede estar mal. */
export function GET() {
  return NextResponse.json({ ahora: Date.now() }, { headers: { 'cache-control': 'no-store' } });
}
