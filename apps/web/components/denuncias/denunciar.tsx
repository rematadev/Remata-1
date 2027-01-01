'use client';

import { Flag, Info } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cuando, Dialogo } from '@/components/admin/comun';
import { principal, secundario } from '@/components/cobros/comun';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { enviarDenuncia, miDenuncia, quienSoy, type MiDenuncia } from '@/lib/denuncias/enviar';
import { ESTO, MOTIVOS, type TipoDenuncia } from '@/lib/denuncias/modelo';
import { Opcion } from './opcion';

type Cosa = {
  tipo: TipoDenuncia; id: string;
  /** Qué se denuncia, para que se vea que es eso y no otra cosa. */
  titulo: string; detalle?: string;
  /** Adónde volver al ingresar. Sin esto, a la misma página. */
  volver?: string;
};
type Vista = 'cargando' | 'ingresar' | 'form' | 'enviada' | MiDenuncia;

/** La ventana, fuera del live: su texto es blanco y deslizar cambiaría de live. */
export function VentanaDenuncia(props: Cosa & { onCerrar(): void }) {
  return createPortal(<Dialogos {...props} />, document.body);
}

function Dialogos({ tipo, id, titulo, detalle, volver, onCerrar }: Cosa & { onCerrar(): void }) {
  const [vista, setVista] = useState<Vista>('cargando');
  const [motivo, setMotivo] = useState('');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [ingresar, setIngresar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const listo = useRef<HTMLButtonElement>(null);
  const campoId = useId();

  useEffect(() => {
    let vigente = true;
    void (async () => {
      const yo = await quienSoy().catch(() => null);
      const ya = yo ? await miDenuncia(tipo, id) : null;
      if (vigente) setVista(!yo ? 'ingresar' : ya ?? 'form');
    })();
    return () => { vigente = false; };
  }, [tipo, id]);

  const terminado = vista === 'enviada' || typeof vista === 'object';
  // El formulario desaparece: el foco va a lo único que queda por tocar.
  useEffect(() => { if (terminado) listo.current?.focus(); }, [terminado]);

  const obligatorio = motivo === 'otro';

  async function enviar() {
    if (ocupado.current || !motivo) return;
    if (obligatorio && !texto.trim()) {
      setError('Contanos qué pasó antes de enviar.');
      return campo.current?.focus();
    }
    ocupado.current = true;
    setEnviando(true);
    setError('');
    const r = await enviarDenuncia(tipo, id, motivo, texto);
    if (r.ok) setVista('enviada');
    else if (r.ya) setVista(await miDenuncia(tipo, id) ?? { creado_en: '', revisada: false });
    else { setError(r.error); setIngresar(!!r.ingresar); }
    ocupado.current = false;
    setEnviando(false);
  }

  const cierre = <button ref={listo} type="button" className={principal} aria-describedby={`${campoId}-fin`} onClick={onCerrar}>Listo</button>;

  if (vista === 'enviada') {
    return (
      <Dialogo titulo="Recibimos tu denuncia" onCerrar={onCerrar}>
        <p id={`${campoId}-fin`}>El equipo de Remata la va a revisar. Por privacidad, no contamos qué se decide.</p>
        <p className="flex gap-2 rounded-2xl bg-remata-surface-soft p-3 text-sm">
          <Info size={18} aria-hidden="true" className="shrink-0" />
          <span><b>¿Ya compraste y hubo un problema?</b> Abrí un reclamo desde tu orden: así cuidamos tu plata.</span>
        </p>
        {cierre}
      </Dialogo>
    );
  }
  if (typeof vista === 'object') {
    return (
      <Dialogo titulo={`Ya denunciaste ${ESTO[tipo]}`} onCerrar={onCerrar}>
        <p id={`${campoId}-fin`}>
          {vista.creado_en && `La enviaste ${cuando(vista.creado_en, Date.now(), ', ')}. `}
          {vista.revisada ? 'Ya la revisamos. Por privacidad, no contamos qué se decide.' : 'La estamos revisando.'}
        </p>
        {cierre}
      </Dialogo>
    );
  }
  if (vista === 'ingresar') {
    return (
      <Dialogo titulo="Ingresá para denunciar" onCerrar={onCerrar}>
        <p>Necesitamos saber que sos una persona real. No le decimos a nadie que denunciaste.</p>
        <Link className={principal} href={buildAuthPath('/auth', volver ?? window.location.pathname + window.location.search)}>Ingresar</Link>
        <button type="button" className={secundario} onClick={onCerrar}>Ahora no</button>
      </Dialogo>
    );
  }
  return (
    <Dialogo titulo={`Denunciar ${ESTO[tipo]}`} ocupado={enviando} onCerrar={onCerrar}>
      <div className="rounded-2xl bg-remata-surface-muted p-3 [overflow-wrap:anywhere]">
        <p className="font-bold">{titulo}</p>
        {detalle && <p className="text-sm text-remata-secondary">{detalle}</p>}
      </div>
      {vista === 'cargando' ? (
        <>
          <p role="status">Un momento…</p>
          <button type="button" className={secundario} onClick={onCerrar}>Cancelar</button>
        </>
      ) : (
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-bold">¿Qué pasa?</legend>
            {MOTIVOS[tipo].map((m) => (
              <Opcion key={m.clave} grupo={`${campoId}-motivo`} titulo={m.titulo} detalle={m.detalle} elegida={motivo === m.clave}
                disabled={enviando} onElegir={() => { setMotivo(m.clave); setError(''); }} />
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={campoId}><b>Contanos más</b> <span className="text-remata-secondary">({obligatorio ? 'obligatorio' : 'opcional'})</span></label>
            <textarea id={campoId} ref={campo} value={texto} maxLength={500} placeholder="¿Qué viste?" readOnly={enviando}
              required={obligatorio} aria-describedby={`${campoId}-cuenta`}
              onChange={(e) => { setTexto(e.target.value); setError(''); }}
              className="min-h-24 w-full resize-y rounded-2xl border border-remata-control-outline p-3" />
            <p id={`${campoId}-cuenta`} className="text-sm text-remata-secondary tabular-nums">{texto.length}/500</p>
          </div>
          <p className="text-sm">No le decimos a nadie que denunciaste. Solo lo ve el equipo de Remata.</p>
          {error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
          {/* En otra pestaña: salir de acá borraría lo escrito. */}
          {error && ingresar && <a className={secundario} href={buildAuthPath('/auth', '/')} target="_blank" rel="noreferrer">Ingresar en otra pestaña</a>}
          <button type="submit" className={principal} disabled={!motivo || enviando}>
            {enviando ? 'Enviando…' : error ? 'Probar de nuevo' : 'Enviar denuncia'}
          </button>
          <button type="button" className={secundario} disabled={enviando} onClick={onCerrar}>Cancelar</button>
        </form>
      )}
    </Dialogo>
  );
}

/** Abre la denuncia. Con `duenoId` no aparece para quien es dueño de lo que se ve. */
export function BotonDenunciar({ duenoId, className, etiqueta, children, ...cosa }: Cosa & {
  duenoId?: string; className?: string; etiqueta?: string; children?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const [propia, setPropia] = useState(false);

  useEffect(() => {
    if (!duenoId) return;
    let vigente = true;
    quienSoy().then((yo) => vigente && setPropia(yo === duenoId)).catch(() => {});
    return () => { vigente = false; };
  }, [duenoId]);

  if (propia) return null;
  return (
    <>
      <button type="button" aria-label={etiqueta} onClick={() => setAbierto(true)}
        className={className ?? 'inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-remata-secondary underline hover:text-remata-ink'}>
        {children !== undefined ? children : <><Flag size={18} aria-hidden="true" />Denunciar {ESTO[cosa.tipo]}</>}
      </button>
      {abierto && <VentanaDenuncia {...cosa} onCerrar={() => setAbierto(false)} />}
    </>
  );
}
