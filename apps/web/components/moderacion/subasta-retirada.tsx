import Link from 'next/link';
import type { Route } from 'next';
import type { Retirada } from '@/lib/moderacion/retirada';
import { ModerarSubasta } from './moderar-subasta';

const ESTADOS: Record<string, string> = {
  oculta: 'Esta subasta está oculta.', frenada: 'Esta subasta está frenada.', cancelada: 'Esta subasta está cancelada.',
};

export function SubastaRetirada({ subastaId, retirada }: { subastaId: string; retirada: Retirada }) {
  return (
    <main className="container-shell flex max-w-xl flex-col gap-3 py-8 text-remata-ink [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-bold">{retirada.titulo}</h1>
      <p role="status" className="rounded-2xl bg-remata-surface-muted p-4 font-semibold">
        {retirada.cancelada ? 'Remata canceló esta subasta' : ESTADOS[retirada.estado!]}
      </p>
      <Link href={'/subastas' as Route} className="inline-flex min-h-11 w-max items-center font-bold underline">Ver subastas</Link>
      {retirada.estado && <ModerarSubasta subastaId={subastaId} />}
    </main>
  );
}
