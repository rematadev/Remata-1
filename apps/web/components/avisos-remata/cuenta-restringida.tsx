import { Ban, Check, ChevronLeft, CirclePause, Clock, RefreshCw } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import { BUCKET_APELACIONES } from '@/lib/apelaciones/enviar';
import type { MiApelacion } from '@/lib/apelaciones/leer';
import { signOut } from '@/lib/auth/actions/sign-out';
import { cuando } from '@/lib/avisos-remata/cuando';
import { FormularioApelar } from './apelar';
import { Motivo } from './motivo';

const TEXTOS = {
  en_revision: {
    icono: CirclePause,
    titulo: 'Tu cuenta está en revisión',
    sigue: 'Tu cuenta sigue en revisión',
    que: 'Mientras la revisamos no podés usar tu cuenta y tus publicaciones no se ven.',
    noCambia: 'Tus subastas en curso quedaron frenadas. Las órdenes ya creadas no cambian.',
  },
  baneada: { icono: Ban, titulo: 'Tu cuenta fue cerrada', sigue: 'Tu cuenta sigue cerrada', que: 'Ya no podés usar Remata con esta cuenta.', noCambia: null },
  restringida: { icono: Ban, titulo: 'Tu cuenta está suspendida', sigue: 'Tu cuenta sigue suspendida', que: 'Por ahora no podés usar tu cuenta.', noCambia: null },
};

export type EstadoRestringido = keyof typeof TEXTOS;

const boton = 'button-secondary min-h-11 w-full';

function Marco({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-sm content-start gap-4 px-5 py-9 text-remata-ink">
      <p className="text-lg font-black">Remata</p>
      {children}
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

type Apelada = NonNullable<MiApelacion['apelacion']>;

function Paso({ icono: De, hecho, titulo, children }: { icono?: typeof Ban; hecho?: boolean; titulo: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 border-remata-ink ${hecho ? 'bg-remata-ink text-white' : ''}`}>
        {De && <De aria-hidden="true" size={14} />}
      </span>
      <div><b>{titulo}</b><p className="text-sm text-remata-secondary">{children}</p></div>
    </li>
  );
}

function Esperando({ apelacion, estado, avisarA, ahora }: { apelacion: Apelada; estado: EstadoRestringido; avisarA: string | null; ahora: number }) {
  const enviada = cuando(apelacion.creado_en, ahora);
  return (
    <Marco>
      <Icono de={Clock} />
      <h1 className="text-2xl font-bold">Recibimos tu apelación</h1>
      <ol className="grid gap-4">
        <Paso icono={Check} hecho titulo="Enviada">{enviada.charAt(0).toUpperCase() + enviada.slice(1)}</Paso>
        <Paso icono={Clock} titulo="Remata la está revisando">{TEXTOS[estado].sigue} mientras tanto.</Paso>
        <Paso titulo="Te respondemos">Volvé a esta pantalla o a tu perfil para ver la respuesta.{avisarA && ` También te avisamos a ${avisarA}.`}</Paso>
      </ol>
      <details className="rounded-2xl border border-remata-line px-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-bold">Ver lo que mandaste</summary>
        <div className="grid gap-3 pb-4">
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{apelacion.texto}</p>
          {apelacion.fotos.map((ruta, i) => (
            <FotoPrivada key={ruta} ruta={ruta} bucket={BUCKET_APELACIONES} alt={`Foto ${i + 1} que mandaste`}
              className="max-h-72 w-full rounded-xl bg-remata-surface-soft object-contain" />
          ))}
        </div>
      </details>
    </Marco>
  );
}

function Respuesta({ apelacion, ahora }: { apelacion: Apelada; ahora: number }) {
  if (!apelacion.respuesta) return null;
  return (
    <Motivo texto={apelacion.respuesta}
      titulo={`Respuesta de Remata${apelacion.respondida_en ? ` · ${cuando(apelacion.respondida_en, ahora)}` : ''}`} />
  );
}

function NoAceptada({ apelacion, estado, motivo, ahora }: { apelacion: Apelada; estado: EstadoRestringido; motivo: string | null; ahora: number }) {
  return (
    <Marco>
      <Icono de={TEXTOS[estado].icono} />
      <h1 className="text-2xl font-bold">{TEXTOS[estado].sigue}</h1>
      <p>Leímos tu apelación y mantenemos la decisión.</p>
      <Respuesta apelacion={apelacion} ahora={ahora} />
      {motivo && <Motivo texto={motivo} titulo="Motivo de la decisión" />}
      <p className="text-sm text-remata-secondary">Ya usaste tu apelación por esta decisión.</p>
    </Marco>
  );
}

/** La respuesta a quien vuelve a la pantalla donde esperaba. */
export function ApelacionAceptada({ apelacion, continuar, ahora }: { apelacion: Apelada; continuar: string; ahora: number }) {
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-sm content-start gap-4 px-5 py-9 text-remata-ink">
      <p className="text-lg font-black">Remata</p>
      <Icono de={Check} />
      <h1 className="text-2xl font-bold">Aceptamos tu apelación</h1>
      <p>Tu cuenta está habilitada otra vez.</p>
      <Respuesta apelacion={apelacion} ahora={ahora} />
      <Link href={continuar as Route} className="button-primary min-h-11 w-full">Continuar</Link>
    </main>
  );
}

/** El formulario, con el motivo de la decisión que se apela. */
export function ApelarDecision({ usuarioId, decisionId, motivo, volver, correo }: {
  usuarioId: string; decisionId: number; motivo: string | null; volver: string; correo?: string;
}) {
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-sm content-start gap-4 px-5 py-5 text-remata-ink">
      <Link href={volver as Route} className="inline-flex min-h-11 w-max items-center gap-1 font-bold underline">
        <ChevronLeft aria-hidden="true" size={20} />Volver
      </Link>
      <FormularioApelar usuarioId={usuarioId} decisionId={decisionId} volver={volver} correo={correo}>
        {motivo && <Motivo texto={motivo} />}
      </FormularioApelar>
    </main>
  );
}

export function CuentaRestringida({ estado, motivo, mia, apelar, conCorreo, ahora }: {
  /** Si Remata puede mandar correos. */
  conCorreo: boolean;
  estado: EstadoRestringido; motivo: string | null;
  /** Null: no se pudo leer. */
  mia: MiApelacion | null;
  apelar: string; ahora: number;
}) {
  const texto = TEXTOS[estado];
  const apelacion = mia?.apelacion;
  if (apelacion?.estado === 'pendiente') return <Esperando apelacion={apelacion} estado={estado} avisarA={conCorreo ? apelacion.correo ?? null : null} ahora={ahora} />;
  if (apelacion?.estado === 'mantenida') return <NoAceptada apelacion={apelacion} estado={estado} motivo={motivo} ahora={ahora} />;
  return (
    <Marco>
      <Icono de={texto.icono} />
      <h1 className="text-2xl font-bold">{texto.titulo}</h1>
      <p>{texto.que}</p>
      {motivo && <Motivo texto={motivo} />}
      {texto.noCambia && <p className="text-sm text-remata-secondary">{texto.noCambia}</p>}
      {mia?.puede_apelar && (
        <>
          <p>¿Creés que es un error? Contanos tu versión.</p>
          <Link href={apelar as Route} className="button-primary min-h-11 w-full">Apelar</Link>
        </>
      )}
      {!mia && <p role="alert" className="text-sm">No pudimos cargar tu apelación. Volvé a cargar la página.</p>}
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
