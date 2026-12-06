'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { formatPrecio } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { SubastaDetalle, PujaItem } from '@/lib/subastas/types';
import { CountdownTimer } from './countdown-timer';
import { PujaForm } from './puja-form';
import { PujasHistorial } from './pujas-historial';

type SubastaDetailViewProps = {
  subasta: SubastaDetalle;
  pujasIniciales: PujaItem[];
  userId: string | null;
};

export function SubastaDetailView({ subasta: initial, pujasIniciales, userId }: SubastaDetailViewProps) {
  const [precioActual, setPrecioActual] = useState(initial.precioActual);
  const [totalPujas, setTotalPujas] = useState(initial.totalPujas);
  const [finalizaEn, setFinalizaEn] = useState(initial.finalizaEn);
  const [pujas, setPujas] = useState<PujaItem[]>(pujasIniciales);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`subasta-${initial.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'subastas', filter: `id=eq.${initial.id}` },
        (payload) => {
          const updated = payload.new as { precio_actual: number; total_pujas: number; finaliza_en: string };
          setPrecioActual(updated.precio_actual);
          setTotalPujas(updated.total_pujas);
          setFinalizaEn(updated.finaliza_en);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pujas', filter: `subasta_id=eq.${initial.id}` },
        (payload) => {
          const newPuja = payload.new as { id: string; comprador_id: string; monto: number; created_at: string };
          setPujas((prev) => [
            { id: newPuja.id, compradorId: newPuja.comprador_id, compradorNombre: 'Postor', monto: newPuja.monto, creadaEn: newPuja.created_at },
            ...prev,
          ]);
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [initial.id]);

  const { producto, vendedor } = initial;
  const esActiva = initial.estado === 'activa';
  const esMiSubasta = userId === vendedor.id;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">

      {/* ── Columna izquierda: foto + detalles ── */}
      <div className="flex-1">
        {/* Galería */}
        <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-remata-sand">
          {producto.fotos[0] ? (
            <Image
              src={producto.fotos[0]}
              alt={producto.titulo}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
              priority
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-6xl text-remata-stone/20">
              📦
            </div>
          )}
        </div>

        {/* Info del producto */}
        <div className="mt-5 flex flex-col gap-3">
          <h1 className="text-2xl font-bold leading-tight text-remata-ink sm:text-3xl">
            {producto.titulo}
          </h1>

          <span className="inline-flex w-fit rounded-full bg-remata-sand px-3 py-1 text-xs font-medium text-remata-stone">
            {CONDICION_LABELS[producto.condicion]}
          </span>

          {producto.descripcion && (
            <p className="text-sm leading-relaxed text-remata-stone">
              {producto.descripcion}
            </p>
          )}

          {/* Vendedor */}
          {vendedor.tiendaSlug ? (
            <Link
              href={`/tiendas/${vendedor.tiendaSlug}`}
              className="mt-2 flex items-center gap-3 rounded-2xl bg-remata-sand/50 px-4 py-3 transition-colors hover:bg-remata-sand border border-remata-stone/10"
            >
              <div className="avatar-amber h-10 w-10 shrink-0 text-sm">
                {vendedor.nombreCompleto.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-remata-ink">{vendedor.nombreCompleto}</p>
                <p className="text-xs text-remata-stone">@{vendedor.tiendaSlug}</p>
              </div>
              <span className="text-xs text-remata-orange">Ver tienda →</span>
            </Link>
          ) : (
            <div className="mt-2 flex items-center gap-3 rounded-2xl bg-remata-sand/50 px-4 py-3 border border-remata-stone/10">
              <div className="avatar-amber h-10 w-10 shrink-0 text-sm">
                {vendedor.nombreCompleto.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-remata-ink">{vendedor.nombreCompleto}</p>
                <p className="text-xs text-remata-stone">Vendedor</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Columna derecha: puja + historial ── */}
      <div className="w-full shrink-0 lg:w-[380px]">
        <div className="sticky top-4 flex flex-col gap-4">

          {/* Panel de precio y timer */}
          <div className="rounded-2xl border border-remata-stone/10 bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-remata-stone">
                  Precio actual
                </p>
                <p
                  className="mt-1 text-4xl font-bold tracking-tight text-remata-orange"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {formatPrecio(precioActual)}
                </p>
              </div>
              <CountdownTimer finalizaEn={finalizaEn} />
            </div>

            <div className="mt-4 flex flex-wrap gap-4 border-t border-remata-stone/8 pt-4 text-xs text-remata-stone">
              <span className="flex items-center gap-1">
                <span className="text-remata-orange">🔥</span>
                {totalPujas} {totalPujas === 1 ? 'puja' : 'pujas'}
              </span>
              <span>Base: {formatPrecio(producto.precioBase)}</span>
              <span>Mín +{formatPrecio(initial.incrementoMinimo)}</span>
            </div>

            {/* Formulario de puja */}
            {esActiva && !esMiSubasta && userId && (
              <div className="mt-5">
                <PujaForm
                  subastaId={initial.id}
                  precioActual={precioActual}
                  incrementoMinimo={initial.incrementoMinimo}
                />
              </div>
            )}

            {esActiva && esMiSubasta && (
              <p className="mt-4 rounded-xl bg-remata-sand px-4 py-2.5 text-xs text-remata-stone">
                No podés pujar en tu propia subasta.
              </p>
            )}

            {esActiva && !userId && (
              <Link
                href={`/auth?redirect=/subastas/${initial.id}`}
                className="button-primary mt-5 w-full justify-center"
              >
                Ingresá para pujar
              </Link>
            )}

            {!esActiva && (
              <p className="mt-4 rounded-xl bg-remata-sand px-4 py-2.5 text-center text-xs font-medium text-remata-stone">
                Esta subasta terminó
              </p>
            )}
          </div>

          {/* Historial de pujas */}
          <PujasHistorial pujas={pujas} userId={userId} />
        </div>
      </div>
    </div>
  );
}
