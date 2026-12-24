import Image from 'next/image';
import Link from 'next/link';
import type { Route } from 'next';
import { formatPrecio } from '@/lib/subastas/format';
import type { OrdenLive } from '@/lib/subastas/types';

export function OrdenLiveFila({ orden, contraparte }: { orden: OrdenLive; contraparte: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-black/[0.06] bg-white p-4">
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-remata-sand">
        {orden.producto.foto ? (
          <Image src={orden.producto.foto} alt="" fill sizes="64px" className="object-cover" />
        ) : (
          <div aria-hidden="true" className="flex h-full w-full items-center justify-center text-2xl">📦</div>
        )}
      </div>
      <div className="min-w-0 flex-1 basis-40">
        <Link href={`/ordenes/live/${orden.id}` as Route} className="flex min-h-11 items-center text-sm font-semibold text-remata-ink underline-offset-2 hover:underline">
          <span className="min-w-0 [overflow-wrap:anywhere]">{orden.producto.titulo}</span>
        </Link>
        <p className="break-words text-xs text-remata-stone">{contraparte}</p>
      </div>
      <div className="ml-auto text-right">
        <p className="text-lg font-extrabold text-remata-ink">{formatPrecio(orden.monto)}</p>
        <p className="mt-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">Pagada en un live</p>
      </div>
    </div>
  );
}
