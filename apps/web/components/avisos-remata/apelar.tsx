'use client';

import { Info } from 'lucide-react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SelectorFotos } from '@/components/evidencia/selector-fotos';
import { useFotos } from '@/components/evidencia/use-fotos';
import { enviarApelacion, fotosApelacion } from '@/lib/apelaciones/enviar';

const MINIMO = 20;
const MAXIMO = 1000;
// La misma regla que la base.
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function FormularioApelar({ usuarioId, decisionId, volver, correo, children }: {
  usuarioId: string; decisionId: number; volver: string;
  /** El de su cuenta o vacío. Sin definir: Remata no puede mandar correos y no se pide. */
  correo?: string; children?: ReactNode;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [email, setEmail] = useState(correo ?? '');
  const [error, setError] = useState('');
  const [avance, setAvance] = useState('');
  const fotos = useFotos(3);
  const ocupado = useRef(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const campoCorreo = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);

  async function enviar() {
    if (ocupado.current || fotos.preparando) return;
    const limpio = texto.trim();
    if (limpio.length < MINIMO) {
      setError(`Contanos un poco más: escribí al menos ${MINIMO} letras.`);
      return campo.current?.focus();
    }
    const mail = correo === undefined ? '' : email.trim();
    if (mail && !CORREO.test(mail)) {
      setError('Revisá el correo: le falta algo.');
      return campoCorreo.current?.focus();
    }
    ocupado.current = true;
    setError('');
    setAvance('Enviando…');
    const subidas = await fotos.subir(fotosApelacion, usuarioId, '', setAvance);
    if (subidas.ok) setAvance('Enviando…');
    const r = subidas.ok ? await enviarApelacion(decisionId, limpio, subidas.rutas, mail || null) : subidas;
    // Si una respuesta se perdió, el segundo intento encuentra la primera ya guardada.
    if (r.ok || r.codigo === 'YA_APELADA') {
      router.replace(volver as Route);
      router.refresh();
      return;
    }
    if (r.codigo === 'FOTOS_INVALIDAS') fotos.olvidarSubidas();
    // Cambió la decisión o ya está habilitada: la página muestra cómo quedó y lo escrito sigue.
    if (r.codigo === 'DECISION_CAMBIO' || r.codigo === 'CUENTA_HABILITADA') router.refresh();
    setError(r.error);
    setAvance('');
    ocupado.current = false;
  }

  const enviando = !!avance;
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <h1 ref={titulo} tabIndex={-1} className="text-2xl font-bold focus:outline-none">Apelar la decisión</h1>
      {children}
      <div className="grid gap-1.5">
        <label htmlFor="apelar-texto" className="font-bold">¿Por qué creés que es un error?</label>
        <textarea id="apelar-texto" ref={campo} value={texto} maxLength={MAXIMO} disabled={enviando} aria-describedby="apelar-ayuda"
          placeholder="Contá qué pasó con tus palabras" onChange={(e) => { setTexto(e.target.value); setError(''); }}
          className="min-h-40 w-full resize-y rounded-2xl border border-remata-control-outline bg-white p-3" />
        <p id="apelar-ayuda" className="flex justify-between gap-3 text-sm text-remata-secondary">
          <span>Entre 20 y 1.000 letras</span>
          <span className="tabular-nums">{texto.trim().length.toLocaleString('es-BO')}/1.000</span>
        </p>
      </div>
      <div role="group" aria-labelledby="apelar-fotos-titulo" className="grid gap-2">
        <p id="apelar-fotos-titulo"><b>Fotos que ayuden</b> <span className="text-sm text-remata-secondary">(opcional, hasta 3)</span></p>
        <SelectorFotos fotos={fotos} id="apelar-fotos" etiqueta="Foto" bloqueado={enviando} />
        <p className="text-sm text-remata-secondary">
          Por ejemplo una factura o el producto funcionando. No mandes fotos de tu carnet. Solo las ve quien revisa la apelación.
        </p>
      </div>
      {correo !== undefined && (
        <div className="grid gap-1.5">
          <label htmlFor="apelar-correo"><b>Correo para avisarte</b> <span className="text-sm text-remata-secondary">(opcional)</span></label>
          <input id="apelar-correo" ref={campoCorreo} type="email" autoComplete="email" maxLength={254} value={email} disabled={enviando}
            placeholder="nombre@correo.com" aria-describedby="apelar-correo-ayuda" onChange={(e) => { setEmail(e.target.value); setError(''); }}
            className="min-h-11 w-full rounded-2xl border border-remata-control-outline bg-white px-3" />
          <p id="apelar-correo-ayuda" className="text-sm text-remata-secondary">Te avisamos cuando haya respuesta. La leés acá, en Remata.</p>
        </div>
      )}
      <p className="flex gap-2 rounded-2xl bg-remata-surface-soft p-3 text-sm">
        <Info size={18} aria-hidden="true" className="shrink-0" />
        <span>Podés apelar <b>una sola vez</b> por esta decisión. Revisá bien antes de enviar.</span>
      </p>
      {error && (
        <p role="alert" className="rounded-2xl border border-remata-red-live p-3 text-sm font-semibold text-remata-red-live">{error}</p>
      )}
      <button type="submit" disabled={enviando || fotos.preparando} className="button-primary min-h-11 w-full">{avance || 'Enviar apelación'}</button>
      <p className="sr-only" role="status">{avance}</p>
    </form>
  );
}
