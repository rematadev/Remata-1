'use client';

import { Banknote, Box, Clock, Flag, Home, IdCard, List, Menu, MessageSquare, Tag, User, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { nombresDeNiveles, seccionesDe, type Nivel, type SeccionId } from '@/lib/admin/secciones';
import { Dialogo } from './comun';

const ICONOS: Record<SeccionId, typeof Home> = {
  inicio: Home, denuncias: Flag, cuentas: User, apelaciones: MessageSquare, publicaciones: Box, tags: Tag, cierres: Clock,
  pagos: Banknote, identidades: IdCard, equipo: Users, historial: List,
};
const enlace = 'flex min-h-11 items-center gap-2.5 rounded-xl border-l-4 px-2.5 py-1.5 text-sm';

export function MenuPanel({ niveles, nombre, numeros = {} }: {
  niveles: Nivel[]; nombre: string; numeros?: Partial<Record<SeccionId, number>>;
}) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  const secciones = seccionesDe(niveles);
  const esActual = (href: string) => (href === '/admin' ? ruta === href : ruta === href || ruta.startsWith(`${href}/`));
  const actual = secciones.find((s) => esActual(s.href));
  useEffect(() => setAbierto(false), [ruta]);

  const lista = (
    <>
      <nav aria-label="Menú del panel">
        <ul className="grid gap-0.5">
          {secciones.map(({ id, href, titulo }) => {
            const Icono = ICONOS[id];
            return (
              <li key={id}>
                <Link href={href} aria-current={esActual(href) ? 'page' : undefined} onClick={() => setAbierto(false)}
                  className={`${enlace} ${esActual(href) ? 'border-remata-accent bg-white font-extrabold' : 'border-transparent font-semibold hover:bg-white'}`}>
                  <Icono size={20} aria-hidden="true" className="shrink-0" />{titulo}
                  {!!numeros[id] && (
                    <span className="ml-auto rounded-full bg-remata-ink px-2 text-xs font-bold tabular-nums text-white">
                      {numeros[id]}<span className="sr-only"> pendientes</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 border-t border-remata-line px-2.5 pt-3 text-sm">
          <p className="font-bold">{nombre}</p>
          <p>{nombresDeNiveles(niveles)}</p>
          <Link href="/" className="inline-flex min-h-11 items-center font-bold underline">Volver a Remata</Link>
        </div>
      </nav>
    </>
  );

  return (
    <>
      <aside className="hidden border-r border-remata-line bg-remata-surface-muted px-3 py-4 text-remata-ink lg:block">
        <p className="px-2.5 pb-4 text-lg font-extrabold">
          Remata<span className="block text-xs font-semibold text-remata-secondary">Panel de Remata</span>
        </p>
        {lista}
      </aside>
      <div className="container-shell flex items-center justify-between gap-2 border-b border-remata-line py-2.5 text-remata-ink lg:hidden">
        <p className="min-w-0 text-sm text-remata-secondary">
          Panel de Remata
          <span aria-hidden="true" className="block text-xl font-bold text-remata-ink">{actual?.titulo}</span>
        </p>
        <button type="button" aria-haspopup="dialog" aria-expanded={abierto} onClick={() => setAbierto(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-remata-control-outline px-5 font-bold">
          <Menu size={20} aria-hidden="true" />Menú
        </button>
      </div>
      {abierto && (
        <Dialogo titulo="Menú" onCerrar={() => setAbierto(false)}>
          <button type="button" onClick={() => setAbierto(false)}
            className="inline-flex min-h-11 w-max items-center gap-2 self-end rounded-full border border-remata-control-outline px-5 font-bold">
            <X size={20} aria-hidden="true" />Cerrar
          </button>
          <div className="rounded-2xl bg-remata-surface-muted p-2">{lista}</div>
        </Dialogo>
      )}
    </>
  );
}
