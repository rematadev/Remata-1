'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { usePathname } from 'next/navigation';

/** "Mi tienda" covers the store page and the sales panel. */
export function esRutaMiTienda(pathname: string) {
  return pathname === '/tienda/editar' || pathname === '/vender' || pathname.startsWith('/vender/');
}

const matchers: Record<string, (pathname: string) => boolean> = {
  '/tienda/editar': esRutaMiTienda,
};

function estaActivo(href: string, pathname: string) {
  const matcher = matchers[href];
  return matcher ? matcher(pathname) : pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const activo = estaActivo(href, pathname);

  return (
    <Link
      href={href as Route}
      prefetch={false}
      aria-current={activo ? 'page' : undefined}
      className={`rounded-full px-1.5 py-2 text-sm font-medium transition-colors lg:px-4 hover:bg-remata-sand/40 hover:text-remata-ink ${
        activo ? 'text-remata-ink' : 'text-remata-stone'
      }`}
    >
      {children}
    </Link>
  );
}
