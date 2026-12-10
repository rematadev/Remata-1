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
import styles from './subasta-detail-view.module.css';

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
    <div className={styles.detail}>
      <header className={styles.intro}>
        <h1>{producto.titulo}</h1>
        <p className={styles.condition}>{CONDICION_LABELS[producto.condicion]}</p>
      </header>

      <section className={styles.decision} aria-label="La subasta">
        <h2>La subasta</h2>
        <p className={styles.secondary}>Precio actual</p>
        <p className={styles.price}>{formatPrecio(precioActual)}</p>
        <p className={styles.count}>{totalPujas} {totalPujas === 1 ? 'puja' : 'pujas'}</p>

        <div className={styles.closing}>
          <p>Tiempo restante</p>
          <CountdownTimer finalizaEn={finalizaEn} />
        </div>

        <div className={styles.facts}>
          <p>Precio base: {formatPrecio(producto.precioBase)}</p>
          <p>Incremento mínimo: {formatPrecio(initial.incrementoMinimo)}</p>
        </div>

        {esActiva && !esMiSubasta && userId && (
          <div className={styles.bidForm}>
            <PujaForm
              subastaId={initial.id}
              precioActual={precioActual}
              incrementoMinimo={initial.incrementoMinimo}
            />
          </div>
        )}

        {esActiva && esMiSubasta && (
          <p className={styles.notice}>No podés pujar en tu propia subasta.</p>
        )}

        {esActiva && !userId && (
          <Link href={`/auth?redirect=/subastas/${initial.id}`} className={styles.action}>
            Ingresá para pujar
          </Link>
        )}

        {!esActiva && (
          <p className={styles.notice}>Esta subasta terminó</p>
        )}
      </section>

      <section className={styles.gallery} aria-label="Fotos del producto">
        <div className={styles.photo}>
          {producto.fotos[0] ? (
            <Image
              src={producto.fotos[0]}
              alt={producto.titulo}
              fill
              sizes="(max-width: 760px) 100vw, 55vw"
              className="object-cover"
              priority
            />
          ) : (
            <div className={styles.photoFallback}>Sin foto</div>
          )}
        </div>
      </section>

      <section className={styles.description} aria-label="Detalles del producto">
        <h2>Detalles del producto</h2>
        {producto.descripcion && <p>{producto.descripcion}</p>}
      </section>

      <section className={styles.seller} aria-label="Vendedor">
        <h2>Vendedor</h2>
        {vendedor.tiendaSlug ? (
          <Link href={`/tiendas/${vendedor.tiendaSlug}`} className={styles.sellerCard}>
            <span className={styles.avatar} aria-hidden="true">
              {vendedor.nombreCompleto.charAt(0).toUpperCase()}
            </span>
            <div className={styles.sellerIdentity}>
              <p className={styles.sellerName}>{vendedor.nombreCompleto}</p>
              <p className={styles.secondary}>@{vendedor.tiendaSlug}</p>
            </div>
            <span className={styles.storeLink}>Ver tienda →</span>
          </Link>
        ) : (
          <div className={styles.sellerCard}>
            <span className={styles.avatar} aria-hidden="true">
              {vendedor.nombreCompleto.charAt(0).toUpperCase()}
            </span>
            <div className={styles.sellerIdentity}>
              <p className={styles.sellerName}>{vendedor.nombreCompleto}</p>
              <p className={styles.secondary}>Vendedor</p>
            </div>
          </div>
        )}
      </section>

      <section className={styles.history} aria-label="Actividad de pujas">
        <PujasHistorial pujas={pujas} userId={userId} />
      </section>
    </div>
  );
}
