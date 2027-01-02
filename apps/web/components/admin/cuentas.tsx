'use client';

import { Ban, Check, CirclePause, Info, MessageSquareOff, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { ConfirmarAccion } from '@/components/moderacion/confirmar-accion';
import { NOMBRE_NIVEL, type Nivel } from '@/lib/admin/secciones';
import { fechaCorta, nombreAccion } from '@/lib/admin/textos';
import { cuando, nombreCorto } from './comun';
import { PerfilPublico, type Recibidas } from './perfil-publico';

export type Ficha = {
  cuenta: {
    id: string; nombre: string; usuario: string | null; celular: string | null; verificada: boolean; ventas: number;
    publicaciones_activas: number; publicaciones_total: number; estado: string;
    motivo: string | null; motivo_por: string | null; motivo_en: string | null;
    es_propia: boolean; es_del_equipo: boolean; niveles: Nivel[];
    puede_revisar: boolean; puede_banear: boolean; puede_reactivar: boolean;
    /** Las dos faltan para quien no puede ver silencios. */
    silencio?: {
      id: string; alcance: 'live' | 'todos'; live_titulo: string | null; desde: string; hasta: string | null; motivo: string; por: string | null;
    } | null;
    silencios_30d?: number;
    /** Estas faltan para quien no puede moderar el contenido. */
    foto?: string | null;
    foto_bloqueada_hasta?: string | null;
    nombre_bloqueado_hasta?: string | null;
    tienda?: {
      slug: string; oculta_en: string | null; motivo: string | null; por: string | null; por_revisar: boolean; slug_anterior: string | null;
    } | null;
    fotos_retiradas?: { ruta: string; ruta_copia: string; en: string; motivo: string; por: string | null; copiada: boolean }[];
  };
  historial: { id: number; accion: string; motivo: string; actor_nombre: string | null; creado_en: string }[];
};

const ESTADOS: Record<string, { texto: string; Icono: typeof Check; clase: string }> = {
  habilitada: { texto: 'Habilitada', Icono: Check, clase: 'border-remata-surface-soft bg-remata-surface-soft' },
  en_revision: { texto: 'En revisión', Icono: CirclePause, clase: 'border-remata-red-live text-remata-red-live' },
  baneada: { texto: 'Baneada', Icono: Ban, clase: 'border-remata-red-live bg-remata-red-live text-white' },
};

export function EstadoCuenta({ estado, nombre }: { estado: string; nombre?: string }) {
  const { texto, Icono, clase } = ESTADOS[estado] ?? ESTADOS.habilitada;
  return (
    <span className={`inline-flex w-max items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${clase}`}>
      <Icono size={14} aria-hidden="true" />{nombre ?? texto}
    </span>
  );
}

type Tipo = 'revisar' | 'reactivar' | 'banear';

function textos(tipo: Tipo, nombre: string) {
  if (tipo === 'revisar') {
    return {
      titulo: `¿Poner en revisión a ${nombre}?`, intro: 'Es una pausa mientras se revisa. Se puede deshacer.',
      si: 'Sí, poner en revisión', hecho: 'Pusimos la cuenta en revisión.',
      consecuencias: ['No va a poder entrar a su cuenta.', 'Sus publicaciones dejan de verse.',
        'Sus subastas en curso se frenan. No vuelven solas: quien vende decide si las reinicia o las archiva.',
        'Si iba ganando una subasta, el resultado queda en espera.', 'Las órdenes ya creadas no se tocan.'],
    };
  }
  if (tipo === 'reactivar') {
    return {
      titulo: `¿Reactivar a ${nombre}?`, intro: 'Vuelve a usar Remata como antes.', si: 'Sí, reactivar', hecho: 'Reactivamos la cuenta.',
      consecuencias: ['Puede entrar a su cuenta.', 'Las subastas frenadas no vuelven solas: quien vende decide si las reinicia o las archiva.',
        'Las pujas anteriores no pasan a la subasta nueva.'],
    };
  }
  return {
    titulo: `¿Banear para siempre a ${nombre}?`, intro: 'Es la sanción más grave. Usala solo si no debe volver.',
    si: 'Banear para siempre', hecho: 'Baneamos la cuenta.',
    consecuencias: ['No va a poder volver a entrar.', 'Sus publicaciones dejan de verse y sus subastas en curso se cierran.',
      'Las subastas que iba ganando se archivan. No pasan al segundo.', 'Las ventas, pagos e historial quedan guardados.'],
  };
}

const banear = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-remata-red-live px-5 font-bold text-remata-red-live';

export function FichaCuenta({ ficha: { cuenta: c, historial }, verPublicaciones, calificaciones, esDueno = false, yo }: {
  ficha: Ficha; verPublicaciones: boolean;
  /** Null: no se pudieron leer. Sin la propiedad no se muestran. */
  calificaciones?: Recibidas | null;
  esDueno?: boolean; yo?: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<Tipo | null>(null);
  const [hecho, setHecho] = useState('');
  const [levantando, setLevantando] = useState(false);
  const [ahora] = useState(() => Date.now());
  const titulo = useRef<HTMLHeadingElement>(null);
  const s = c.silencio;
  // La base cuenta también el que corre.
  const anteriores = (c.silencios_30d ?? 0) - (s ? 1 : 0);
  const nombre = c.nombre || (c.usuario ? `@${c.usuario}` : 'esta cuenta');
  const t = abierto && textos(abierto, nombreCorto(nombre));
  const abrir = (tipo: Tipo) => { setHecho(''); setAbierto(tipo); };
  const dato = (que: string, cuanto: string) => (
    <div><dt className="text-sm text-remata-secondary">{que}</dt><dd className="font-bold">{cuanto}</dd></div>
  );

  return (
    <section aria-label={`Ficha de ${nombre}`} className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere] lg:rounded-2xl lg:border lg:border-remata-line lg:p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold">{nombre}</h2>
          {c.usuario && <p className="text-sm text-remata-secondary">@{c.usuario}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {c.es_del_equipo && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-remata-surface-soft px-3 py-1 text-xs font-bold">
              <ShieldCheck size={14} aria-hidden="true" />Del equipo
            </span>
          )}
          <EstadoCuenta estado={c.estado} />
        </div>
      </header>
      <p role="status" className={hecho ? 'rounded-2xl bg-remata-surface-muted px-4 py-3 font-semibold' : 'sr-only'}>{hecho}</p>
      {(c.es_propia || c.es_del_equipo) && (
        <p className="flex gap-2 rounded-2xl bg-remata-surface-soft p-3 text-sm">
          <Info size={18} aria-hidden="true" className="shrink-0" />
          {c.es_propia ? 'Es tu cuenta: nadie actúa sobre lo propio.'
            : 'Es del equipo de Remata, así que acá no se puede sancionar. El Dueño cambia su nivel desde Equipo.'}
        </p>
      )}
      {c.estado !== 'habilitada' && c.motivo && (
        <div className="rounded-2xl bg-remata-surface-muted p-3">
          <p className="text-sm font-bold">
            {c.estado === 'baneada' ? 'Baneada' : 'En revisión'}{c.motivo_en && ` desde ${fechaCorta(c.motivo_en)}`}{c.motivo_por && ` · ${c.motivo_por}`}
          </p>
          <p>{c.motivo}</p>
        </div>
      )}
      {s && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-remata-line pt-3">
          <div className="min-w-0">
            <span className="inline-flex w-max items-center gap-1.5 rounded-full border border-remata-red-live px-3 py-1 text-xs font-bold text-remata-red-live">
              <MessageSquareOff size={14} aria-hidden="true" />Silenciada
            </span>
            <p className="mt-1.5">
              {s.alcance === 'todos' && s.hasta ? `En todos los lives, hasta ${cuando(s.hasta, ahora)}` : `Solo en el live “${s.live_titulo ?? ''}”`}
            </p>
            <p className="text-sm text-remata-secondary">“{s.motivo}”{s.por && ` · ${s.por}`}</p>
          </div>
          <button type="button" className={`${secundario} sm:!w-auto`} onClick={() => { setHecho(''); setLevantando(true); }}>Dejar que escriba</button>
        </div>
      )}
      {anteriores > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-remata-line pt-3">
          <div>
            <h3 className="font-bold">Silencios anteriores</h3>
            <p className="text-sm text-remata-secondary">{anteriores} en los últimos 30 días</p>
          </div>
          <a href="#historial-cuenta" className="inline-flex min-h-11 items-center text-sm font-bold underline">Ver historial</a>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-3">
        {!!c.niveles.length && dato('Nivel', c.niveles.map((n) => NOMBRE_NIVEL[n]).join(' y '))}
        {dato('Celular', c.celular ?? 'Sin celular')}
        {dato('Identidad', c.verificada ? 'Verificada' : 'Sin verificar')}
        {dato('Ventas', String(c.ventas))}
        {dato('Publicaciones', `${c.publicaciones_activas} activas · ${c.publicaciones_total} en total`)}
      </dl>
      {verPublicaciones && (
        <Link href={`/admin/publicaciones?usuario=${c.id}` as Route} className="inline-flex min-h-11 w-max items-center text-sm font-bold underline">
          Ver sus publicaciones<span aria-hidden="true">&nbsp;→</span>
        </Link>
      )}
      {c.puede_revisar && <button type="button" className={secundario} onClick={() => abrir('revisar')}>Poner en revisión</button>}
      {c.puede_reactivar && <button type="button" className={principal} onClick={() => abrir('reactivar')}>Reactivar</button>}
      {c.estado === 'baneada' && !c.puede_reactivar && !c.es_propia && !c.es_del_equipo && (
        <p className="text-sm text-remata-secondary">Solo el Dueño puede reactivar una cuenta baneada.</p>
      )}
      {c.puede_banear && (
        <div className="border-t border-remata-line pt-3">
          <button type="button" className={`${banear} w-full sm:w-max`} onClick={() => abrir('banear')}>
            <Ban size={18} aria-hidden="true" />Banear para siempre
          </button>
        </div>
      )}
      {c.foto !== undefined && !c.es_propia && (
        <PerfilPublico cuenta={c} nombre={nombre} calificaciones={calificaciones} puede={!c.es_del_equipo || esDueno} yo={yo}
          onHecho={(texto) => {
            setHecho(texto);
            setTimeout(() => titulo.current?.focus());
          }}
          onAbrir={() => setHecho('')} />
      )}
      <div>
        <h3 id="historial-cuenta" className="font-bold">Historial de esta cuenta</h3>
        {!historial.length && <p className="text-sm text-remata-secondary">Todavía no hay acciones.</p>}
        <ul>
          {historial.map((h) => (
            <li key={h.id} className="border-b border-remata-line py-2">
              <b className="block">{nombreAccion(h.accion)}</b>
              <span className="text-sm text-remata-secondary">{fechaCorta(h.creado_en)} · {h.actor_nombre ?? 'Sin nombre'}</span>
              <p>“{h.motivo}”</p>
            </li>
          ))}
        </ul>
      </div>
      {levantando && s && (
        <ConfirmarAccion titulo={`¿Dejar que ${nombreCorto(nombre)} vuelva a escribir?`} intro="El silencio termina ahora."
          consecuencias={['Los mensajes que se ocultaron no vuelven.']} quien={nombreCorto(nombre)} si="Sí, dejar que escriba"
          motivoOpcional ayuda="Queda en el historial." pedir={() => ({ tipo: 'levantar', id: s.id })}
          onCerrar={() => setLevantando(false)} onRefrescar={() => router.refresh()}
          onHecho={() => {
            setHecho('Ya puede volver a escribir.');
            setLevantando(false);
            setTimeout(() => titulo.current?.focus());
          }} />
      )}
      {abierto && t && (
        <ConfirmarAccion titulo={t.titulo} intro={t.intro} consecuencias={t.consecuencias} quien={nombreCorto(nombre)} si={t.si}
          esGrave={abierto === 'banear'} pedir={() => ({ tipo: abierto, id: c.id })}
          onCerrar={() => setAbierto(null)} onRefrescar={() => router.refresh()}
          onHecho={() => {
            setHecho(t.hecho);
            setAbierto(null);
            // El botón que abrió el diálogo puede desaparecer.
            setTimeout(() => titulo.current?.focus());
          }} />
      )}
    </section>
  );
}
