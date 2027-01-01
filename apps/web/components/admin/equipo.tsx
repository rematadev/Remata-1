'use client';

import { Banknote, CircleAlert, Eye, Search, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import type { Encontrado, Miembro } from '@/lib/admin/consultas';
import { buscarParaEquipo, guardarEnEquipo, quitarDelEquipo } from '@/lib/admin/equipo';
import { NOMBRE_NIVEL, TITULO_PAGINA, type Nivel } from '@/lib/admin/secciones';
import { Dialogo, Etiqueta, nombreCorto } from './comun';

const SIN_SABER = 'No sabemos si se guardó. Actualizamos la lista: revisala antes de volver a intentar.';
const SIN_BUSQUEDA = 'No pudimos buscar. Intentá de nuevo.';
const ICONO_NIVEL = { moderador: Eye, pagos: Banknote, dueno: ShieldCheck };
const OPCIONES: [Nivel, string][] = [
  ['moderador', 'Cuentas, publicaciones y lives. Puede poner en revisión.'],
  ['pagos', 'Pagos, reclamos, QR e identidades.'],
  ['dueno', 'Todo, además de banear para siempre y manejar el equipo.'],
];
const campo = 'w-full min-w-0 rounded-2xl border border-remata-control-outline px-3 font-normal';
const alerta = 'text-sm font-semibold text-remata-red-live';

type Persona = { id: string; nombre: string | null; usuario: string | null };
type Abierto = { tipo: 'agregar' } | { tipo: 'cambiar' | 'quitar'; miembro: Miembro };

const nombreDe = (p: Persona) => p.nombre || (p.usuario ? `@${p.usuario}` : 'Cuenta sin nombre');
const corto = (p: Persona) => nombreCorto(nombreDe(p));

function Ficha({ persona, children }: { persona: Persona; children?: ReactNode }) {
  const iniciales = nombreDe(persona).replace('@', '').split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-remata-surface-soft font-bold">{iniciales}</span>
      <p className="min-w-0 break-words">
        <b>{nombreDe(persona)}</b>{children}
        {persona.usuario && <span className="block text-sm text-remata-secondary">@{persona.usuario}</span>}
      </p>
    </div>
  );
}

/** El motivo queda escrito si falla; un segundo toque mientras se manda no hace nada. */
function useEnvio(onHecho: () => void) {
  const router = useRouter();
  const ocupado = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  async function enviar(accion: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    setError('');
    const r = await accion().catch(() => {
      router.refresh();
      return { ok: false as const, error: SIN_SABER };
    });
    ocupado.current = false;
    setEnviando(false);
    if (r.ok) onHecho();
    else setError(r.error);
  }
  return { enviando, error, setError, enviar };
}

function Motivo({ quien, valor, onCambio }: { quien: string; valor: string; onCambio(v: string): void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-bold">Motivo (obligatorio)</label>
      <textarea id={id} value={valor} maxLength={500} aria-describedby={`${id}-ayuda`} onChange={(e) => onCambio(e.target.value)}
        placeholder="Explicá qué pasó con palabras simples" className={`${campo} min-h-24 resize-y py-2.5`} />
      <p id={`${id}-ayuda`} className="text-sm text-remata-secondary">{quien} va a ver este motivo.</p>
    </div>
  );
}

function FormNiveles({ persona, actuales, si, onCerrar, onHecho }: {
  persona: Persona; actuales: Nivel[]; si: string; onCerrar(): void; onHecho(): void;
}) {
  const [niveles, setNiveles] = useState<Nivel[]>(actuales);
  const [motivo, setMotivo] = useState('');
  const { enviando, error, setError, enviar } = useEnvio(onHecho);

  // «Dueño» ya incluye los otros dos.
  const marcar = (nivel: Nivel, on: boolean) => {
    setError('');
    setNiveles((antes) => !on ? antes.filter((n) => n !== nivel)
      : nivel === 'dueno' ? ['dueno']
        : OPCIONES.map(([n]) => n).filter((n) => n !== 'dueno' && (n === nivel || antes.includes(n))));
  };

  function mandar(e: FormEvent) {
    e.preventDefault();
    if (!niveles.length) return setError('Elegí al menos un nivel.');
    if (!motivo.trim()) return setError('Escribí el motivo antes de seguir.');
    void enviar(() => guardarEnEquipo(persona.id, niveles, motivo.trim()));
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={mandar}>
      <Ficha persona={persona} />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1.5 font-bold">Qué puede hacer</legend>
        {OPCIONES.map(([nivel, detalle]) => (
          <label key={nivel} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border border-remata-line px-3 py-2.5 has-checked:border-remata-accent has-checked:bg-remata-surface-muted">
            <input type="checkbox" className="size-5 shrink-0 accent-remata-accent" checked={niveles.includes(nivel)}
              onChange={(e) => marcar(nivel, e.target.checked)} />
            <span><b className="block">{NOMBRE_NIVEL[nivel]}</b><span className="text-sm text-remata-secondary">{detalle}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-remata-secondary">Podés marcar Moderador y Pagos a la vez. “Dueño” ya incluye los dos.</p>
      <Motivo quien={corto(persona)} valor={motivo} onCambio={(v) => { setMotivo(v); setError(''); }} />
      {error && <p role="alert" className={alerta}>{error}</p>}
      <button type="submit" className={principal} disabled={enviando}>{enviando ? 'Enviando…' : si}</button>
      <button type="button" className={secundario} disabled={enviando} onClick={onCerrar}>Cancelar</button>
    </form>
  );
}

function Agregar({ onCerrar, onHecho }: { onCerrar(): void; onHecho(persona: Persona): void }) {
  const [usuario, setUsuario] = useState('');
  const [resultados, setResultados] = useState<Encontrado[] | null>(null);
  const [elegido, setElegido] = useState<Encontrado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const ocupado = useRef(false);
  const id = useId();

  async function buscar(e: FormEvent) {
    e.preventDefault();
    if (usuario.trim().replace(/^@/, '').length < 2) return setError('Escribí al menos 2 letras del usuario.');
    if (ocupado.current) return;
    ocupado.current = true;
    setBuscando(true);
    setError('');
    setResultados(null);
    const r = await buscarParaEquipo(usuario.trim()).catch(() => ({ ok: false as const, error: SIN_BUSQUEDA }));
    ocupado.current = false;
    setBuscando(false);
    if (r.ok) setResultados(r.usuarios);
    else setError(r.error);
  }

  return (
    <Dialogo titulo="Agregar persona" onCerrar={onCerrar}>
      {elegido ? (
        <FormNiveles persona={elegido} actuales={[]} si="Agregar al equipo" onCerrar={onCerrar} onHecho={() => onHecho(elegido)} />
      ) : (
        <>
          <form noValidate className="flex flex-col gap-3" onSubmit={(e) => void buscar(e)}>
            <label htmlFor={id} className="font-bold">Usuario</label>
            <input id={id} value={usuario} maxLength={21} autoComplete="off" autoCapitalize="none" spellCheck={false}
              onChange={(e) => setUsuario(e.target.value)} className={`${campo} min-h-12`} />
            <button type="submit" disabled={buscando}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-remata-ink px-5 font-bold text-white disabled:opacity-60">
              <Search size={18} aria-hidden="true" />Buscar
            </button>
            <p className="text-sm text-remata-secondary">Tiene que tener ya su cuenta en Remata.</p>
          </form>
          {error && <p role="alert" className={alerta}>{error}</p>}
          <div aria-live="polite" className="flex flex-col gap-3">
            {resultados && !resultados.length && <p>No encontramos ningún usuario que empiece así.</p>}
            {resultados?.map((r) => (
              <div key={r.id} className="flex flex-col gap-2 rounded-2xl border border-remata-line p-3">
                <Ficha persona={r} />
                {r.en_equipo ? <p className="text-sm font-semibold">Ya está en el equipo: cambiá su nivel desde la lista.</p>
                  : <button type="button" className={secundario} onClick={() => setElegido(r)}>Elegir a {corto(r)}</button>}
              </div>
            ))}
          </div>
          <button type="button" className={secundario} onClick={onCerrar}>Cancelar</button>
        </>
      )}
    </Dialogo>
  );
}

function Quitar({ miembro, onCerrar, onHecho }: { miembro: Miembro; onCerrar(): void; onHecho(): void }) {
  const [motivo, setMotivo] = useState('');
  const { enviando, error, setError, enviar } = useEnvio(onHecho);
  return (
    <Dialogo titulo={`¿Quitar a ${corto(miembro)} del equipo?`} ocupado={enviando} onCerrar={onCerrar}>
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        if (!motivo.trim()) return setError('Escribí el motivo antes de seguir.');
        void enviar(() => quitarDelEquipo(miembro.id, motivo.trim()));
      }}>
        <ul className="grid list-disc gap-1 pl-5">
          <li>Deja de entrar al Panel de Remata.</li>
          <li>Su cuenta de Remata sigue igual.</li>
          <li>Lo que hizo queda en el historial.</li>
        </ul>
        <Motivo quien={corto(miembro)} valor={motivo} onCambio={(v) => { setMotivo(v); setError(''); }} />
        {error && <p role="alert" className={alerta}>{error}</p>}
        <button type="button" disabled={enviando} onClick={onCerrar}
          className="min-h-11 rounded-full bg-remata-ink px-5 font-bold text-white disabled:opacity-60">No, volver</button>
        <button type="submit" disabled={enviando}
          className="min-h-11 rounded-full border border-remata-red-live px-5 font-bold text-remata-red-live disabled:opacity-60">
          {enviando ? 'Enviando…' : 'Quitar del equipo'}
        </button>
      </form>
    </Dialogo>
  );
}

const accion = 'min-h-11 min-w-11 rounded-full border px-4 text-sm font-bold disabled:cursor-not-allowed disabled:border-dashed disabled:border-remata-secondary disabled:bg-remata-surface-soft disabled:text-remata-secondary';

/** `miembros` null: no se pudo cargar. */
export function Equipo({ miembros, yo }: { miembros: Miembro[] | null; yo: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [hecho, setHecho] = useState('');
  const titulo = useRef<HTMLHeadingElement>(null);
  const cerrar = () => setAbierto(null);
  const abrir = (a: Abierto) => { setHecho(''); setAbierto(a); };
  function listo(texto: string) {
    setHecho(texto);
    cerrar();
    // El botón que abrió el diálogo puede haber desaparecido: el foco va al título.
    setTimeout(() => titulo.current?.focus());
  }
  const hayOtroDueno = (id: string) => miembros!.some((m) => m.id !== id && !m.restringida && m.niveles.includes('dueno'));

  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 ref={titulo} tabIndex={-1} className={TITULO_PAGINA}>Equipo</h1>
        {miembros && (
          <button type="button" onClick={() => abrir({ tipo: 'agregar' })}
            className="min-h-11 rounded-full bg-remata-accent px-5 font-bold text-white shadow-[var(--shadow-accent)] hover:bg-remata-accent-hover">
            Agregar persona
          </button>
        )}
      </header>
      <p role="status" className={hecho ? 'rounded-2xl bg-remata-surface-muted px-4 py-3 font-semibold' : 'sr-only'}>{hecho}</p>
      {!miembros ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className={alerta}>No pudimos cargar el equipo.</p>
          <button type="button" className={`${accion} border-remata-control-outline`} onClick={() => router.refresh()}>Reintentar</button>
        </div>
      ) : (
        <ul className="border-t border-remata-line">
          {miembros.map((m) => {
            const unico = m.niveles.includes('dueno') && !hayOtroDueno(m.id);
            const ayuda = `unico-${m.id}`;
            return (
              <li key={m.id} className="grid gap-3 border-b border-remata-line py-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem] xl:items-center">
                <Ficha persona={m}>{m.id === yo && <span className="text-sm text-remata-secondary"> (vos)</span>}</Ficha>
                <div className="flex flex-wrap gap-2">
                  {m.niveles.map((n) => {
                    const Icono = ICONO_NIVEL[n];
                    return <Etiqueta key={n}><Icono size={15} aria-hidden="true" />{NOMBRE_NIVEL[n]}</Etiqueta>;
                  })}
                  {m.restringida && <Etiqueta fuerte><CircleAlert size={15} aria-hidden="true" />Cuenta suspendida</Etiqueta>}
                </div>
                <div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={unico} aria-describedby={unico ? ayuda : undefined}
                      aria-label={`Cambiar nivel de ${nombreDe(m)}`} className={`${accion} border-remata-control-outline`}
                      onClick={() => abrir({ tipo: 'cambiar', miembro: m })}>Cambiar nivel</button>
                    <button type="button" disabled={unico} aria-describedby={unico ? ayuda : undefined}
                      aria-label={`Quitar a ${nombreDe(m)} del equipo`} className={`${accion} border-remata-red-live text-remata-red-live`}
                      onClick={() => abrir({ tipo: 'quitar', miembro: m })}>Quitar</button>
                  </div>
                  {unico && (
                    <p id={ayuda} className="mt-1.5 text-sm text-remata-secondary">
                      {m.id === yo ? 'Sos el único Dueño.' : 'Es el único Dueño.'} Nombrá otro antes de cambiar o quitar este.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {abierto?.tipo === 'agregar' && (
        <Agregar onCerrar={cerrar} onHecho={(p) => listo(`Agregamos a ${corto(p)} al equipo.`)} />
      )}
      {abierto?.tipo === 'cambiar' && (
        <Dialogo titulo={`Cambiar nivel de ${corto(abierto.miembro)}`} onCerrar={cerrar}>
          <FormNiveles persona={abierto.miembro} actuales={abierto.miembro.niveles} si="Guardar cambios" onCerrar={cerrar}
            onHecho={() => listo(`Cambiamos el nivel de ${corto(abierto.miembro)}.`)} />
        </Dialogo>
      )}
      {abierto?.tipo === 'quitar' && (
        <Quitar miembro={abierto.miembro} onCerrar={cerrar} onHecho={() => listo(`Quitamos a ${corto(abierto.miembro)} del equipo.`)} />
      )}
    </main>
  );
}
