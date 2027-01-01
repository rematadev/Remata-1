import { Ban, CirclePause, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { signOut } from '@/lib/auth/actions/sign-out';
import { Motivo } from './motivo';

/** Único lugar del botón "Escribir a Remata": se agrega cuando exista el número de WhatsApp. */
function EscribirARemata(): ReactNode {
  return null;
}

const TEXTOS = {
  en_revision: {
    icono: CirclePause,
    titulo: 'Tu cuenta está en revisión',
    que: 'Mientras la revisamos no podés usar tu cuenta y tus publicaciones no se ven.',
    noCambia: 'Tus subastas en curso quedaron frenadas. Las órdenes ya creadas no cambian.',
  },
  baneada: { icono: Ban, titulo: 'Tu cuenta fue cerrada', que: 'Ya no podés usar Remata con esta cuenta.', noCambia: null },
  restringida: { icono: Ban, titulo: 'Tu cuenta está suspendida', que: 'Por ahora no podés usar tu cuenta.', noCambia: null },
};

export type EstadoRestringido = keyof typeof TEXTOS;

const boton = 'button-secondary min-h-11 w-full';

function Marco({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-sm content-start gap-4 px-5 py-9 text-remata-ink">
      <p className="text-lg font-black">Remata</p>
      {children}
      <EscribirARemata />
      <Link href="/subastas" className={boton}>Ver subastas</Link>
      <form action={signOut}>
        <button type="submit" className={boton}>Cerrar sesión</button>
      </form>
    </main>
  );
}

const Icono = ({ de: De }: { de: typeof Ban }) => (
  <span className="grid h-12 w-12 place-items-center rounded-full bg-remata-surface-muted text-remata-accent">
    <De aria-hidden="true" size={22} />
  </span>
);

export function CuentaRestringida({ estado, motivo }: { estado: EstadoRestringido; motivo: string | null }) {
  const texto = TEXTOS[estado];
  return (
    <Marco>
      <Icono de={texto.icono} />
      <h1 className="text-2xl font-bold">{texto.titulo}</h1>
      <p>{texto.que}</p>
      {motivo && <Motivo texto={motivo} />}
      {texto.noCambia && <p className="text-sm text-remata-secondary">{texto.noCambia}</p>}
    </Marco>
  );
}

/** No se pudo verificar: sigue bloqueada, sin decir que está suspendida. */
export function CuentaSinComprobar({ reintentar }: { reintentar: string }) {
  return (
    <Marco>
      <Icono de={RefreshCw} />
      <h1 className="text-2xl font-bold">No pudimos comprobar tu cuenta</h1>
      <p role="alert">Revisá tu conexión y probá de nuevo.</p>
      {/* Enlace común: vuelve a pedir la página al servidor. */}
      <a href={reintentar} className="button-primary min-h-11 w-full">Reintentar</a>
    </Marco>
  );
}
