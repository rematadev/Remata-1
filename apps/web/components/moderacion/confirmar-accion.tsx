'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Dialogo } from '@/components/admin/comun';
import { principal, secundario } from '@/components/cobros/comun';
import { ejecutar, type Accion } from '@/lib/moderacion/acciones';

const volverFuerte = 'min-h-11 rounded-full bg-remata-ink px-5 font-bold text-white disabled:opacity-60';
const grave = 'min-h-11 rounded-full border border-remata-red-live bg-white px-5 font-bold text-remata-red-live disabled:opacity-60';

/** Confirmación de una acción sobre otra persona: explica qué pasa y pide el motivo. */
export function ConfirmarAccion({
  titulo, intro, consecuencias = [], quien, si, esGrave, ayuda, motivoOpcional, volverAlFinal, motivoInicial = '', onMotivo,
  pedir, onCerrar, onHecho, onRefrescar, children,
}: {
  titulo: string; intro?: string; consecuencias?: string[];
  /** «El vendedor», el nombre de la persona… */
  quien: string; si: string;
  /** Reemplaza a «… va a ver este motivo.» */
  ayuda?: string;
  motivoOpcional?: boolean;
  volverAlFinal?: boolean;
  /** Para no perder lo escrito si se vuelve atrás. */
  motivoInicial?: string; onMotivo?(motivo: string): void;
  /** El botón fuerte pasa a ser «No, volver». */
  esGrave?: boolean;
  /** Devuelve qué falta elegir cuando todavía no se puede mandar. */
  pedir(): Accion | string;
  onCerrar(): void; onHecho(data: Record<string, unknown>): void; onRefrescar(): void; children?: ReactNode;
}) {
  const [motivo, setMotivo] = useState(motivoInicial);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  async function mandar() {
    if (ocupado.current) return;
    const accion = pedir();
    if (typeof accion === 'string') return setError(accion);
    if (!motivoOpcional && !motivo.trim()) {
      setError('Escribí el motivo antes de seguir.');
      return campo.current?.focus();
    }
    ocupado.current = true;
    setEnviando(true);
    setError('');
    const r = await ejecutar(accion, motivo.trim());
    // Con cualquier respuesta: lo que se ve pudo quedar viejo.
    onRefrescar();
    ocupado.current = false;
    setEnviando(false);
    if (r.ok) onHecho(r.data);
    else setError(r.error);
  }

  const volver = (
    <button type="button" className={esGrave ? volverFuerte : secundario} disabled={enviando} onClick={onCerrar}>No, volver</button>
  );
  return (
    <Dialogo titulo={titulo} ocupado={enviando} onCerrar={onCerrar}>
      <form noValidate className="flex flex-col gap-4 [overflow-wrap:anywhere]" onSubmit={(e) => { e.preventDefault(); void mandar(); }}>
        {intro && <p>{intro}</p>}
        {children}
        {!!consecuencias.length && (
          <ul className="grid gap-1.5 text-sm">
            {consecuencias.map((c) => (
              <li key={c} className="flex gap-2"><Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />{c}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="font-bold">Motivo ({motivoOpcional ? 'opcional' : 'obligatorio'})</label>
          <textarea id={id} ref={campo} value={motivo} maxLength={500} aria-describedby={`${id}-ayuda`}
            placeholder="Explicá qué pasó con palabras simples"
            onChange={(e) => { setMotivo(e.target.value); onMotivo?.(e.target.value); setError(''); }}
            className="min-h-24 w-full resize-y rounded-2xl border border-remata-control-outline p-3 font-normal" />
          {error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
          <p id={`${id}-ayuda`} className="text-sm text-remata-secondary">{ayuda ?? `${quien} va a ver este motivo.`}</p>
        </div>
        {!volverAlFinal && volver}
        <button type="submit" className={esGrave ? grave : principal} disabled={enviando}>{enviando ? 'Enviando…' : si}</button>
        {volverAlFinal && volver}
      </form>
    </Dialogo>
  );
}
