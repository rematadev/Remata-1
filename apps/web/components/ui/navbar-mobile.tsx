'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { usePathname } from 'next/navigation';
import { Home, Search, PlusCircle, Radio, ShoppingBag, Store, User } from 'lucide-react';
import { esRutaMiTienda } from './nav-link';

type NavbarMobileProps = {
  isAuth: boolean;
};

type MobileTab = {
  href: string;
  label: string;
  icon: typeof Home;
  match: (pathname: string) => boolean;
};

export function NavbarMobile({ isAuth }: NavbarMobileProps) {
  const pathname = usePathname();

  const tabs: MobileTab[] = [
    {
      href: '/',
      label: 'Inicio',
      icon: Home,
      match: (p) => p === '/',
    },
    {
      href: '/subastas',
      label: 'Subastas',
      icon: Search,
      match: (p) => p.startsWith('/subastas'),
    },
    {
      href: '/lives',
      label: 'Lives',
      icon: Radio,
      match: (p) => p === '/lives' || p.startsWith('/lives/'),
    },
    // Every signed-in user can publish; a store is optional.
    ...(isAuth
      ? [{
          href: '/publicar',
          label: 'Publicar',
          icon: PlusCircle,
          match: (p: string) => p === '/publicar',
        },
        // Every signed-in user: create the (optional) store or manage it.
        {
          href: '/tienda/editar',
          label: 'Mi tienda',
          icon: Store,
          match: esRutaMiTienda,
        }]
      : []),
    {
      href: isAuth ? '/mis-ordenes' : '/auth',
      label: isAuth ? 'Pujas' : 'Ingresar',
      icon: ShoppingBag,
      match: (p) => p.startsWith('/mis-ordenes'),
    },
    {
      href: isAuth ? '/perfil' : '/auth',
      label: isAuth ? 'Perfil' : 'Cuenta',
      icon: User,
      match: (p) => p === '/perfil' || p.startsWith('/mis-subastas'),
    },
  ];

  return (
    <nav
      data-bottomnav
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-remata-stone/10 bg-remata-canvas/95 backdrop-blur-md sm:hidden"
    >
      <div className="flex items-center justify-around py-2 min-[360px]:px-2">
        {tabs.map((tab) => {
          const isActive = tab.match(pathname);
          const Icon = tab.icon;

          return (
            <Link
              key={tab.href + tab.label}
              href={tab.href as Route}
              aria-current={isActive ? 'page' : undefined}
              className={`
                flex flex-col items-center gap-1 rounded-xl min-w-0 flex-1 py-1.5 text-center text-xs font-medium max-[359px]:text-[0.6875rem] min-[360px]:px-1 transition-all
                ${isActive
                  ? 'text-remata-orange'
                  : 'text-remata-stone hover:text-remata-ink'
                }
              `}
            >
              {/* Active indicator dot */}
              {isActive && (
                <span
                  className="absolute -top-px h-0.5 w-6 rounded-full bg-remata-orange"
                  aria-hidden="true"
                />
              )}
              <Icon
                size={21}
                strokeWidth={isActive ? 2.5 : 1.75}
              />
              {tab.label}
            </Link>
          );
        })}
      </div>
      <div className="h-[env(safe-area-inset-bottom)]" />
    </nav>
  );
}
