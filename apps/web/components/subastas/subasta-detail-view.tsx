'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { puntoTexto, SIN_PUNTOS } from '@/lib/envios/config';
import Image from 'next/image';
import Link from 'next/link';
import { Shield } from 'lucide-react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { formatPrecio } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { SubastaDetalle, PujaItem } from '@/lib/subastas/types';
import { CountdownTimer } from './countdown-timer';
import { EstadoBadge } from './estado-badge';
import { EXPLICACION_PAUSA } from '@/lib/subastas/pausa';
import { BotonDenunciar } from '@/components/denuncias/denunciar';
import { VerificadoBadge } from '@/components/identidad/verificado-badge';
import { PujaForm } from './puja-form';
import { PujasHistorial } from './pujas-historial';
import styles from './subasta-detail-view.module.css';

type SubastaDetailViewProps = {
  subasta: SubastaDetalle;
  pujasIniciales: PujaItem[];
  userId: string | null;
  /** Lo que solo ve el equipo de Remata. */
  equipo?: ReactNode;
  /** Cuándo la corrigió Remata y, para quien pujó, su aviso sin leer. */
  correccion?: { corregida: string | null; aviso: string | null };
};

function Galeria({ fotos, titulo }: { fotos: string[]; titulo: string }) {
  const pista = useRef<HTMLUListElement>(null);
  const [actual, setActual] = useState(0);
  const vista = useRef(0);
  const total = fotos.length;

  useEffect(() => { vista.current = actual; }, [actual]);

  // Al girar el celular cambia el ancho y el navegador quedaría en otra foto.
  useEffect(() => {
    const lista = pista.current;
    if (!lista || typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(() => {
      lista.scrollTo?.({ left: vista.current * lista.clientWidth, behavior: 'instant' });
    });
    observador.observe(lista);
    return () => observador.disconnect();
  }, []);

  function ir(i: number) {
    const destino = Math.max(0, Math.min(total - 1, i));
    setActual(destino);
    pista.current?.scrollTo?.({ left: destino * pista.current.clientWidth });
  }

  function conTeclado(evento: KeyboardEvent) {
    const paso = { ArrowLeft: -1, ArrowRight: 1 }[evento.key];
    if (!paso) return;
    evento.preventDefault();
    ir(actual + paso);
  }

  if (total < 2) {
    return (
      <div className={styles.photo}>
        {fotos[0] ? (
          <Image src={fotos[0]} alt={titulo} fill sizes="(max-width: 760px) 100vw, 55vw" className="object-cover" priority />
        ) : (
          <div className={styles.photoFallback}>Sin foto</div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className={styles.carousel}>
        <ul
          ref={pista}
          className={styles.track}
          tabIndex={0}
          aria-label="Fotos, usá las flechas para cambiar"
          onKeyDown={conTeclado}
          onScroll={(e) => {
            const { scrollLeft, clientWidth } = e.currentTarget;
            if (clientWidth) setActual(Math.round(scrollLeft / clientWidth));
          }}
        >
          {fotos.map((foto, i) => (
            <li key={foto} className={styles.photo}>
              <Image src={foto} alt={`${titulo}, foto ${i + 1} de ${total}`} fill sizes="(max-width: 760px) 100vw, 55vw" className="object-cover" priority={i === 0} />
            </li>
          ))}
        </ul>
        <p className={styles.counter} aria-live="polite">{actual + 1} de {total}</p>
      </div>
      <div className={styles.thumbs}>
        {fotos.map((foto, i) => (
          <button key={foto} type="button" className={styles.thumb} aria-label={`Ver foto ${i + 1} de ${total}`}
            aria-current={i === actual ? 'true' : undefined} onClick={() => ir(i)}>
            <Image src={foto} alt="" fill sizes="64px" className="object-cover" />
          </button>
        ))}
      </div>
    </>
  );
}

export function SubastaDetailView({ subasta: initial, pujasIniciales, userId, equipo, correccion }: SubastaDetailViewProps) {
  const [precioActual, setPrecioActual] = useState(initial.precioActual);
  const [totalPujas, setTotalPujas] = useState(initial.totalPujas);
  const [finalizaEn, setFinalizaEn] = useState(initial.finalizaEn);
  const [estado, setEstado] = useState(initial.estado);
  const [vendidaEnLive, setVendidaEnLive] = useState(initial.vendidaEnLive ?? false);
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
          const updated = payload.new as { precio_actual: number; total_pujas: number; finaliza_en: string; estado?: SubastaDetalle['estado'] };
          const nuevoEstado = updated.estado;
          if (nuevoEstado) {
            // Desde la pausa solo se cancela cuando el live vendió el producto.
            setEstado((previo) => {
              if (previo === 'pausada' && nuevoEstado === 'cancelada') setVendidaEnLive(true);
              return nuevoEstado;
            });
          }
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
  const esActiva = estado === 'activa';
  const sinReloj = estado === 'pausada' || estado === 'cancelada';
  const esMiSubasta = userId === vendedor.id;

  // En el celular las fotos van primero. Sin fotos, el aviso queda más abajo.
  const hayFotos = producto.fotos.length > 0;
  const galeria = (
    <section className={styles.gallery} aria-label="Fotos del producto">
      <Galeria fotos={producto.fotos} titulo={producto.titulo} />
    </section>
  );

  return (
    <div className={styles.detail}>
      {hayFotos && galeria}
      <header className={styles.intro}>
        {correccion?.aviso && (
          <p role="status" className="mb-3 rounded-2xl bg-remata-surface-ice px-4 py-3 text-sm text-remata-ink [overflow-wrap:anywhere]">{correccion.aviso}</p>
        )}
        <h1>{producto.titulo}</h1>
        <p className={styles.condition}>{CONDICION_LABELS[producto.condicion]}</p>
      </header>

      {initial.entregas && (estado === 'programada' || estado === 'activa') && (
        <section className="my-3 flex min-w-0 flex-col gap-1 break-words rounded-2xl border border-remata-line bg-white p-4 text-sm" aria-labelledby="entregas">
          <h2 id="entregas" className="text-base font-bold">Entregas</h2>
          {initial.entregas.length ? (
            <>
              <ul className="flex flex-col gap-2">
                {initial.entregas.map((p) => (
                  <li key={puntoTexto(p) + p.lugar}><b className="block">{puntoTexto(p)}</b>{p.lugar}</li>
                ))}
              </ul>
              <p className="text-remata-secondary">¿No querés esperar? Después de pagar coordinan un Yango o que pases a recogerlo.</p>
            </>
          ) : <p>{SIN_PUNTOS}</p>}
        </section>
      )}

      <section className={styles.decision} aria-label="La subasta">
        <h2>La subasta</h2>
        <p className={styles.secondary}>Precio actual</p>
        <p className={styles.price}>{formatPrecio(precioActual)}</p>
        <p className={styles.count}>{totalPujas} {totalPujas === 1 ? 'puja' : 'pujas'}</p>

        {sinReloj ? (
          <div className={styles.closing}>
            <EstadoBadge estado={estado} />
          </div>
        ) : (
          <div className={styles.closing}>
            <p>Tiempo restante</p>
            <CountdownTimer finalizaEn={finalizaEn} />
          </div>
        )}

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

        {estado === 'pausada' && (
          <p className={styles.notice} role="status">{EXPLICACION_PAUSA}</p>
        )}

        {estado === 'cancelada' && (
          <p className={styles.notice} role="status">
            {vendidaEnLive ? 'Esta subasta se canceló porque el producto se vendió en un live.' : 'Esta subasta se canceló.'}
          </p>
        )}

        {!esActiva && !sinReloj && (
          <p className={styles.notice}>Esta subasta terminó</p>
        )}

        {equipo}
      </section>

      {!hayFotos && galeria}

      <section className={styles.description} aria-label="Detalles del producto">
        <h2>Detalles del producto</h2>
        {producto.descripcion && <p>{producto.descripcion}</p>}
        {correccion?.corregida && (
          <p className="flex items-center gap-2 text-sm text-remata-secondary">
            <Shield size={18} aria-hidden="true" className="shrink-0" />Corregida por Remata {correccion.corregida}
          </p>
        )}
      </section>

      <section className={styles.seller} aria-label="Vendedor">
        <h2>Vendedor</h2>
        {vendedor.tiendaSlug ? (
          <Link href={`/tiendas/${vendedor.tiendaSlug}`} className={styles.sellerCard}>
            <span className={styles.avatar} aria-hidden="true">
              {vendedor.nombreCompleto.charAt(0).toUpperCase()}
            </span>
            <div className={styles.sellerIdentity}>
              <p className={`${styles.sellerName} truncate`}>{vendedor.nombreCompleto}</p>
              {vendedor.verificado && <VerificadoBadge variante="completa" />}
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
              <p className={`${styles.sellerName} truncate`}>{vendedor.nombreCompleto}</p>
              {vendedor.verificado && <VerificadoBadge variante="completa" />}
              <p className={styles.secondary}>Vendedor</p>
            </div>
          </div>
        )}
        {!esMiSubasta && (
          <div className="mt-4">
            <BotonDenunciar tipo="subasta" id={initial.id} titulo={producto.titulo} detalle={`Publicado por ${vendedor.nombreCompleto}`} />
          </div>
        )}
      </section>

      <section className={styles.history} aria-label="Actividad de pujas">
        <PujasHistorial pujas={pujas} userId={userId} />
      </section>
    </div>
  );
}
