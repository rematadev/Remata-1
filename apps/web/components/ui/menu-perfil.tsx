'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { FotoPerfil } from '@/components/ui/foto-perfil';
import { signOut } from '@/lib/auth/actions/sign-out';

const estiloOpcion =
  'block min-h-11 w-full rounded-lg px-3 py-3 text-left text-sm font-medium text-remata-ink hover:bg-remata-sand/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-remata-orange';

export function MenuPerfil({ fotoPerfil, inicial }: { fotoPerfil?: string | null; inicial: string }) {
  const [abierto, setAbierto] = useState(false);
  const pathname = usePathname();
  const panelId = useId();
  const contenedor = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLButtonElement>(null);
  const enlacePerfil = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    setAbierto(false);
  }, [pathname]);

  useEffect(() => {
    if (!abierto) return;

    enlacePerfil.current?.focus();

    function cerrarFuera(evento: PointerEvent) {
      if (evento.target instanceof Node && !contenedor.current?.contains(evento.target)) {
        setAbierto(false);
      }
    }

    document.addEventListener('pointerdown', cerrarFuera, true);
    return () => document.removeEventListener('pointerdown', cerrarFuera, true);
  }, [abierto]);

  function cerrarConFoco() {
    setAbierto(false);
    avatar.current?.focus();
  }

  return (
    <div
      ref={contenedor}
      className="relative shrink-0"
      onBlur={(evento) => {
        if (evento.relatedTarget && !evento.currentTarget.contains(evento.relatedTarget)) {
          setAbierto(false);
        }
      }}
      onKeyDown={(evento) => {
        if (abierto && evento.key === 'Escape') {
          evento.stopPropagation();
          cerrarConFoco();
        }
      }}
    >
      <button
        ref={avatar}
        type="button"
        aria-label="Mi perfil"
        aria-expanded={abierto}
        aria-controls={panelId}
        className="avatar-amber h-11 w-11 cursor-pointer text-sm transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-remata-orange sm:h-9 sm:w-9"
        onClick={() => abierto ? cerrarConFoco() : setAbierto(true)}
      >
        <FotoPerfil ruta={fotoPerfil}>{inicial}</FotoPerfil>
      </button>
      <div
        id={panelId}
        hidden={!abierto}
        className="absolute right-0 top-full mt-2 w-44 rounded-xl border border-remata-stone/10 bg-white p-1 shadow-lg"
      >
        <Link ref={enlacePerfil} href="/perfil" onClick={cerrarConFoco} className={estiloOpcion}>
          Ver Perfil
        </Link>
        <form action={signOut} onSubmit={cerrarConFoco}>
          <button type="submit" className={`${estiloOpcion} cursor-pointer`}>
            Cerra sesión
          </button>
        </form>
      </div>
    </div>
  );
}
