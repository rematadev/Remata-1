import Link from 'next/link';
import type { Route } from 'next';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { NavbarMobile } from './navbar-mobile';

export async function Navbar() {
  const currentUser = await getCurrentUser();

  const isAuth = currentUser.status === 'authenticated';
  const profile = isAuth ? currentUser.user.profile : null;
  const isSeller = profile?.isSeller ?? false;

  return (
    <>
      {/* ── Desktop / Tablet navbar ────────────────────────────── */}
      <header
        data-navbar
        className="sticky top-0 z-50 border-b border-remata-stone/10 bg-remata-canvas/90 backdrop-blur-md"
      >
        <div className="container-shell flex h-16 items-center justify-between gap-4">
          {/* Logo — ahora con Playfair Display */}
          <Link href="/" className="flex items-center">
            <span
              className="text-2xl font-black tracking-tight text-remata-ink"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Rem<span className="italic text-remata-orange">a</span>ta
            </span>
          </Link>

          {/* Links centrales — hidden en mobile */}
          <nav className="hidden items-center gap-1 sm:flex">
            <NavLink href="/subastas">Subastas</NavLink>
            {isSeller && <NavLink href="/mis-subastas">Mis subastas</NavLink>}
            {isAuth && <NavLink href="/mis-ordenes">Mis órdenes</NavLink>}
          </nav>

          {/* Acciones derecha */}
          <div className="flex items-center gap-2.5">
            {isSeller && (
              <Link
                href="/publicar"
                className="hidden items-center gap-1.5 rounded-full bg-remata-orange px-4 py-2 text-xs font-medium text-white shadow-[var(--shadow-amber)] transition-all hover:bg-remata-amber-dark hover:-translate-y-0.5 sm:inline-flex"
              >
                + Publicar
              </Link>
            )}

            {isAuth ? (
              <Link
                href="/perfil"
                className="avatar-amber h-9 w-9 text-sm transition-transform hover:scale-105"
                title="Mi perfil"
              >
                {profile?.fullName?.charAt(0).toUpperCase() ?? '?'}
              </Link>
            ) : (
              <Link
                href="/auth"
                className="rounded-full border border-remata-ink/15 bg-white px-4 py-2 text-xs font-medium text-remata-ink transition-all hover:border-remata-orange hover:text-remata-orange"
              >
                Ingresar
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* ── Mobile bottom nav ──────────────────────────────────── */}
      <NavbarMobile isAuth={isAuth} isSeller={isSeller} />
    </>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href as Route}
      prefetch={false}
      className="rounded-full px-4 py-2 text-sm font-medium text-remata-stone transition-colors hover:bg-remata-sand/40 hover:text-remata-ink"
    >
      {children}
    </Link>
  );
}
