import Link from 'next/link';
import type { Route } from 'next';
import { Video } from 'lucide-react';
import { FotoPerfil } from '@/components/ui/foto-perfil';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { AvisoAyuda } from '@/components/lives/moderadores/aviso-ayuda';
import { NavLink } from './nav-link';
import { NavbarMobile } from './navbar-mobile';

export async function Navbar() {
  const currentUser = await getCurrentUser();

  const isAuth = currentUser.status === 'authenticated';
  const profile = isAuth ? currentUser.user.profile : null;

  return (
    <>
      {/* ── Desktop / Tablet navbar ────────────────────────────── */}
      <header
        data-navbar
        className="sticky top-0 z-50 border-b border-remata-stone/10 bg-remata-canvas/90 backdrop-blur-md"
      >
        <div className="container-shell flex h-16 items-center justify-between gap-2 md:gap-4">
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
            <NavLink href="/lives">Lives</NavLink>
            {isAuth && <NavLink href="/mis-subastas">Mis publicaciones</NavLink>}
            {isAuth && <NavLink href="/mis-ordenes">Mis pujas</NavLink>}
            {isAuth && <NavLink href="/tienda/editar">Mi tienda</NavLink>}
          </nav>

          {/* Acciones derecha */}
          <div className="flex items-center gap-2.5">
            {/* Empezar un live: siempre a mano, fuera de la sección Lives, que es para mirar. */}
            {isAuth && (
              <Link
                href={'/lives/estudio' as Route}
                aria-label="Transmitir en vivo"
                title="Transmitir en vivo"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-remata-control-outline bg-white px-3 text-sm font-medium text-remata-ink transition-all hover:border-remata-orange hover:text-remata-orange sm:min-h-9 sm:min-w-9 sm:px-2 lg:px-4"
              >
                <Video size={18} aria-hidden="true" />
                <span className="sm:hidden lg:inline">Transmitir</span>
              </Link>
            )}
            {isAuth && (
              <Link
                href="/publicar"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-full bg-remata-orange px-3 py-2 text-sm font-medium text-white shadow-[var(--shadow-amber)] transition-all hover:bg-remata-amber-dark hover:-translate-y-0.5 sm:inline-flex lg:px-4"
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
                <FotoPerfil ruta={profile?.fotoPerfil}>{profile?.fullName?.charAt(0).toUpperCase() ?? '?'}</FotoPerfil>
              </Link>
            ) : (
              <Link
                href="/auth"
                className="rounded-full border border-remata-control-outline bg-white px-4 py-2 text-sm font-medium text-remata-ink transition-all hover:border-remata-orange hover:text-remata-orange"
              >
                Ingresar
              </Link>
            )}
          </div>
        </div>
        {isAuth && <AvisoAyuda userId={currentUser.user.id} />}
      </header>

      {/* ── Mobile bottom nav ──────────────────────────────────── */}
      <NavbarMobile isAuth={isAuth} />
    </>
  );
}
