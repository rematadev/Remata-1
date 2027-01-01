'use client';

import { Info } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { secundario } from '@/components/cobros/comun';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import { iniciales } from '@/components/lives/mensaje-chat';
import type { FilaApelacion } from '@/lib/admin/consultas';
import { fechaCorta } from '@/lib/admin/textos';
import { BUCKET_APELACIONES, responderApelacion } from '@/lib/apelaciones/enviar';
import { rutaApelaciones } from '@/lib/apelaciones/ruta';
import { Confirmar, cuando, duracion, Etiqueta, nombreCorto } from './comun';
import { EstadoCuenta } from './cuentas';

export type Apelacion = {
  id: string; usuario_id: string; nombre: string | null; usuario: string | null; cuenta: string;
  decision: { accion: string; motivo: string; creado_en: string; por: string | null; es_propia: boolean };
  texto: string; fotos: string[]; creado_en: string;
  ventas: number; reclamos: number; verificada: boolean; anteriores: { revisiones: number; cierres: number };
  estado: string; respuesta: string | null; respondida_en: string | null; respondida_por: string | null;
  es_mi_respuesta: boolean; puede_responder: boolean; solo_dueno: boolean;
};

const RESULTADO: Record<string, string> = { mantenida: 'Se mantuvo la decisión', reemplazada: 'Hubo otra decisión' };

export function EstadoApelacion({ estado, decision }: { estado: string; decision: string }) {
  if (RESULTADO[estado]) return <Etiqueta>{RESULTADO[estado]}</Etiqueta>;
  if (estado === 'habilitada') return <EstadoCuenta estado="habilitada" />;
  return <EstadoCuenta estado={decision} nombre={decision === 'baneada' ? 'Cerrada' : undefined} />;
}

/** Pendientes: primero la que más espera. */
export function ListaApelaciones({ filas, respondidas, id, ahora }: { filas: FilaApelacion[]; respondidas: boolean; id: string; ahora: number }) {
  return (
    <ul className="lg:overflow-hidden lg:rounded-2xl lg:border lg:border-remata-line">
      {filas.map((a) => (
        <li key={a.id} className="border-b border-remata-line lg:last:border-b-0">
          <Link href={rutaApelaciones(respondidas, a.id)} aria-current={a.id === id ? 'true' : undefined}
            className={`flex min-h-14 gap-3 border-l-4 px-3 py-3 [overflow-wrap:anywhere] ${a.id === id ? 'border-remata-accent bg-remata-surface-soft' : 'border-transparent'}`}>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-remata-surface-muted text-sm font-bold">
              {iniciales(a.nombre ?? '') || '?'}
            </span>
            <span className="grid min-w-0 gap-1">
              <b>{a.nombre || 'Cuenta sin nombre'}</b>
              <span className="text-sm text-remata-secondary">
                {[a.usuario && `@${a.usuario}`, a.estado === 'pendiente'
                  ? `espera hace ${duracion(ahora - Date.parse(a.creado_en))}` : fechaCorta(a.respondida_en ?? a.creado_en)]
                  .filter(Boolean).join(' · ')}
              </span>
              <EstadoApelacion estado={a.estado} decision={a.decision} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Nota({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-2xl bg-remata-surface-soft p-3 text-sm">
      <Info size={18} aria-hidden="true" className="shrink-0" /><p>{children}</p>
    </div>
  );
}

const cuantas = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : '');

export function DetalleApelacion({ apelacion: a, ahora }: { apelacion: Apelacion; ahora: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<'habilitar' | 'mantener' | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [enviada, setEnviada] = useState<string | null>(null);
  const enviando = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const nombre = a.nombre || (a.usuario ? `@${a.usuario}` : 'esta cuenta');
  const corto = nombreCorto(nombre);
  const cerrada = a.decision.accion === 'baneada';
  const pendiente = a.estado === 'pendiente';
  const habilitar = abierto === 'habilitar';
  // Quedó otra respuesta que la que se mandó, de otra persona o de otra pestaña.
  const noSalio = enviada !== null && !pendiente && !(a.es_mi_respuesta && a.respuesta === enviada);

  // Al responderse desaparecen el diálogo y los botones: el foco va al título.
  const antes = useRef(pendiente);
  useEffect(() => {
    if (antes.current && !pendiente) { setAbierto(null); setTimeout(() => titulo.current?.focus()); }
    antes.current = pendiente;
  }, [pendiente]);

  const abrir = (que: 'habilitar' | 'mantener') => { setError(''); setAbierto(que); };

  async function responder(texto: string) {
    if (enviando.current) return;
    enviando.current = true;
    setOcupado(true);
    setError('');
    setEnviada(texto);
    const r = await responderApelacion(a.id, habilitar, texto);
    if (r.ok) setAbierto(null);
    // Sin internet, actualizar sacaría la página y se perdería lo escrito.
    const sinInternet = !r.ok && r.codigo === null && !navigator.onLine;
    if (!r.ok) setError(sinInternet ? 'No hay conexión. Lo que escribiste sigue acá: probá de nuevo cuando vuelva.' : r.error);
    // Con cualquier otra respuesta: lo que se ve pudo quedar viejo.
    if (!sinInternet) router.refresh();
    enviando.current = false;
    setOcupado(false);
  }

  const dato = (que: string, cuanto: string) => (
    <div><dt className="text-sm text-remata-secondary">{que}</dt><dd className="font-bold">{cuanto}</dd></div>
  );
  const avisos = habilitar
    ? ['Puede volver a entrar y vender.', `Sus subastas frenadas no vuelven solas: ${corto} decide si las reinicia o las archiva.`]
    : [`${corto} no puede apelar otra vez por esta decisión.`, 'Más adelante podés reactivar la cuenta desde Cuentas.'];

  return (
    <section aria-label={`Apelación de ${nombre}`} className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere] lg:rounded-2xl lg:border lg:border-remata-line lg:p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold focus:outline-none">{nombre}</h2>
          {a.usuario && <p className="text-sm text-remata-secondary">@{a.usuario}</p>}
        </div>
        <EstadoCuenta estado={a.cuenta} nombre={a.cuenta === 'baneada' ? 'Cerrada' : undefined} />
      </header>
      {noSalio && (
        <div role="alert">
          <Nota>
            <b>{a.estado === 'reemplazada' ? 'Hubo otra decisión sobre esta cuenta.' : `${a.respondida_por ?? 'Otra persona'} ya respondió esta apelación.`}</b>{' '}
            Tu respuesta no se envió.
          </Nota>
        </div>
      )}
      <div className="rounded-2xl bg-remata-surface-muted p-3">
        <p className="text-sm font-bold">
          {cerrada ? 'Cerrada' : 'En revisión'} desde {cuando(a.decision.creado_en, ahora, ', ')}{a.decision.por && ` · ${a.decision.por}`}
        </p>
        <p>{a.decision.motivo}</p>
      </div>
      <div className="border-l-4 border-remata-accent pl-3">
        <h3 className="text-sm font-bold">Lo que dice {corto} · {cuando(a.creado_en, ahora, ', ')}</h3>
        <p className="whitespace-pre-line">{a.texto}</p>
      </div>
      {!!a.fotos.length && (
        <div className="grid gap-2 sm:grid-cols-3">
          {a.fotos.map((ruta, i) => (
            <FotoPrivada key={ruta} ruta={ruta} bucket={BUCKET_APELACIONES} alt={`Foto ${i + 1} que mandó ${corto}`}
              className="max-h-96 w-full rounded-xl bg-remata-surface-soft object-contain" />
          ))}
        </div>
      )}
      {a.respuesta && (
        <div className="rounded-2xl bg-remata-surface-muted p-3">
          <p className="text-sm font-bold">
            Respuesta: {a.estado === 'habilitada' ? 'se habilitó' : 'se mantuvo la decisión'}
            {a.respondida_en && ` · ${cuando(a.respondida_en, ahora, ', ')}`}{a.respondida_por && ` · ${a.respondida_por}`}
          </p>
          <p>{a.respuesta}</p>
        </div>
      )}
      {a.estado === 'reemplazada' && !noSalio && <Nota>Hubo otra decisión sobre esta cuenta, así que esta apelación ya no se responde.</Nota>}
      <dl className="grid grid-cols-2 gap-3">
        {dato('Ventas terminadas', String(a.ventas))}
        {dato('Reclamos abiertos', String(a.reclamos))}
        {dato('Identidad', a.verificada ? 'Verificada' : 'Sin verificar')}
        {dato('Decisiones anteriores', [cuantas(a.anteriores.revisiones, 'revisión', 'revisiones'), cuantas(a.anteriores.cierres, 'cierre', 'cierres')]
          .filter(Boolean).join(' · ') || 'Ninguna')}
      </dl>
      <Link href={`/admin/cuentas?id=${a.usuario_id}` as Route} className="inline-flex min-h-11 w-max max-w-full items-center text-sm font-bold underline">
        Ver la cuenta completa y su historial
      </Link>
      {a.solo_dueno ? <Nota>Solo el <b>Dueño</b> puede volver a abrir una cuenta cerrada.</Nota>
        : a.puede_responder ? (
          // Las dos con el mismo peso: ninguna es la respuesta esperada.
          <div className="flex flex-col gap-2 sm:flex-row sm:[&>button]:w-auto">
            <button type="button" className={secundario} onClick={() => abrir('habilitar')}>Habilitar la cuenta</button>
            <button type="button" className={secundario} onClick={() => abrir('mantener')}>Mantener la decisión</button>
          </div>
        ) : pendiente && <Nota>No se puede responder: es tuya o de alguien del equipo de Remata.</Nota>}
      {abierto && pendiente && (
        <Confirmar
          titulo={habilitar ? `¿Habilitar la cuenta de ${corto}?` : cerrada ? '¿Mantener la cuenta cerrada?' : '¿Mantener la cuenta en revisión?'}
          etiqueta="Respuesta (obligatoria)" ayuda={`${corto} va a leer esto tal cual.`}
          si={habilitar ? 'Sí, habilitar' : 'Sí, mantener'} ocupado={ocupado} error={error}
          onCerrar={() => setAbierto(null)} onSi={(texto) => void responder(texto)}>
          {a.decision.es_propia && (
            <Nota><b>Esta decisión la tomaste vos.</b> Si hay otra persona en el equipo, es mejor que responda ella.</Nota>
          )}
          <ul className="grid gap-1.5 text-sm">
            {avisos.map((t) => (
              <li key={t} className="flex gap-2"><Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />{t}</li>
            ))}
          </ul>
        </Confirmar>
      )}
    </section>
  );
}
