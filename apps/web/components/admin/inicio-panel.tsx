'use client';

import { Banknote, Check, Clock, Flag, IdCard, MessageSquare, Store, User } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { secundario } from '@/components/cobros/comun';
import type { Pendientes } from '@/lib/admin/pendientes';
import { TITULO_PAGINA } from '@/lib/admin/secciones';
import { cuando, duracion } from './comun';

type Tarjeta = { total: number; titulo: string; detalle: string; ir: string; href: string; Icono: typeof User };

function tarjetas(p: Pendientes, ahora: number): Tarjeta[] {
  const parte = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : '');
  const filas: Tarjeta[] = [];
  const { casos, qr, identidades, cuentas_en_revision: cuentas, apelaciones, denuncias, cierres_fallidos: cierres, tiendas } = p;
  if (denuncias) {
    filas.push({
      total: denuncias.total, titulo: denuncias.total === 1 ? 'Denuncia por revisar' : 'Denuncias por revisar',
      ir: 'Ir a Denuncias', href: '/admin/denuncias', Icono: Flag,
      detalle: denuncias.desde ? `La más vieja, de ${cuando(denuncias.desde, ahora)}` : '',
    });
  }
  if (casos) {
    filas.push({
      total: casos.total, titulo: 'Reclamos y pagos por resolver', ir: 'Ir a Pagos', href: '/admin/pagos', Icono: Banknote,
      detalle: [parte(casos.reclamos, 'reclamo', 'reclamos'), parte(casos.devoluciones, 'devolución', 'devoluciones'), parte(casos.otros, 'otro caso', 'otros casos')]
        .filter(Boolean).join(' · '),
    });
  }
  if (qr) {
    filas.push({
      total: qr.total, titulo: 'QR por comprobar', ir: 'Ir a Pagos', href: '/admin/pagos', Icono: Banknote,
      detalle: qr.desde ? `El más viejo, de hace ${duracion(ahora - Date.parse(qr.desde))}` : '',
    });
  }
  if (identidades) {
    filas.push({
      total: identidades.total, titulo: 'Identidades por revisar', ir: 'Ir a Identidades', href: '/admin/verificaciones', Icono: IdCard,
      detalle: identidades.desde ? `La más vieja, de ${cuando(identidades.desde, ahora)}` : '',
    });
  }
  if (apelaciones) {
    filas.push({
      total: apelaciones.total, titulo: apelaciones.total === 1 ? 'Apelación por responder' : 'Apelaciones por responder',
      ir: 'Ir a Apelaciones', href: '/admin/apelaciones', Icono: MessageSquare,
      detalle: apelaciones.desde ? `La más vieja, de ${cuando(apelaciones.desde, ahora)}` : '',
    });
  }
  if (cuentas !== undefined) {
    filas.push({
      total: cuentas, titulo: cuentas === 1 ? 'Cuenta en revisión' : 'Cuentas en revisión', ir: 'Ir a Cuentas', href: '/admin/cuentas',
      Icono: User, detalle: 'Esperan que las reactiven o se decida',
    });
  }
  if (tiendas) {
    filas.push({
      total: tiendas.total, titulo: tiendas.total === 1 ? 'Tienda por revisar' : 'Tiendas por revisar',
      ir: 'Ir a Cuentas', href: '/admin/cuentas', Icono: Store,
      detalle: tiendas.desde ? `La más vieja, de ${cuando(tiendas.desde, ahora)}` : '',
    });
  }
  if (cierres !== undefined) {
    filas.push({
      total: cierres, titulo: cierres === 1 ? 'Subasta que no se pudo cerrar' : 'Subastas que no se pudieron cerrar',
      ir: cierres === 1 ? 'Ver el cierre' : 'Ver los cierres', href: '/admin/cierres', Icono: Clock, detalle: 'Se vuelve a intentar sola',
    });
  }
  return filas.filter((t) => t.total > 0);
}

/** `pendientes` null: no se pudieron leer. */
export function InicioPanel({ pendientes, ahora }: { pendientes: Pendientes | null; ahora: number }) {
  const router = useRouter();
  const filas = pendientes ? tarjetas(pendientes, ahora) : [];
  const fecha = new Date(ahora).toLocaleDateString('es-BO', { timeZone: 'America/La_Paz', weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink">
      <header>
        <h1 className={TITULO_PAGINA}>Pendientes</h1>
        <p className="text-sm text-remata-secondary">{fecha.charAt(0).toUpperCase() + fecha.slice(1)} · Lo que espera una decisión</p>
      </header>
      {!pendientes ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="font-semibold text-remata-red-live">No pudimos cargar los pendientes.</p>
          <button type="button" className={secundario} onClick={() => router.refresh()}>Reintentar</button>
        </div>
      ) : !filas.length ? (
        <>
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-remata-line p-6 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-remata-surface-soft"><Check size={22} aria-hidden="true" /></span>
            <p className="font-bold">No hay nada pendiente</p>
            <p className="text-sm text-remata-secondary">
              {pendientes.casos ? 'Cuando entre un reclamo, un QR o una identidad para revisar, aparece acá.'
                : 'Cuando haya una denuncia, una cuenta en revisión, una apelación o una subasta sin cerrar, aparece acá.'}
            </p>
          </div>
          <Link href={'/admin/historial' as Route} className={secundario}>Ver el historial</Link>
        </>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filas.map(({ total, titulo, detalle, ir, href, Icono }) => (
            <li key={titulo} className="flex flex-col gap-1 rounded-2xl border border-remata-line p-4">
              <p className="flex items-start justify-between">
                <span className="text-4xl font-bold tabular-nums">{total}</span><Icono size={20} aria-hidden="true" />
              </p>
              <p className="font-bold">{titulo}</p>
              <p className="text-sm text-remata-secondary">{detalle}</p>
              <Link href={href as Route} className="inline-flex min-h-11 w-max items-center text-sm font-bold underline">
                {ir}<span aria-hidden="true">&nbsp;→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
