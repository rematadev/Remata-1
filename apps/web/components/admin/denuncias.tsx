'use client';

import { Ban, Check, CirclePause, Eye, EyeOff, Info, Radio } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { Opcion } from '@/components/denuncias/opcion';
import { iniciales } from '@/components/lives/mensaje-chat';
import { fechaCorta } from '@/lib/admin/textos';
import { ESTO, nombreMotivo, rutaDenuncias, type TipoDenuncia } from '@/lib/denuncias/modelo';
import { resolverDenuncias, type Medida } from '@/lib/denuncias/resolver';
import { formatPrecio } from '@/lib/subastas/format';
import { cuando, Dialogo, duracion, Etiqueta, nombreCorto } from './comun';
import { EstadoCuenta } from './cuentas';

export type FilaDenuncia = {
  tipo: TipoDenuncia; objetivo_id: string; resolucion_id: string | null; titulo: string; personas: number; desde: string;
  denunciado: string | null; accion: string | null; resuelta_en: string | null; estado: string | null; foto: string | null;
};
export type Denuncia = {
  tipo: TipoDenuncia; objetivo_id: string; titulo: string; estado: string | null;
  personas: number; sin_detalle: number; hasta: number;
  motivos: { motivo: string; total: number }[];
  dichos: { texto: string; nombre: string | null; creado_en: string }[];
  subasta: { foto: string | null; precio: number; moneda: string; pujas: number } | null;
  live: { id: string; titulo: string; estado: string; vendedor: string | null } | null;
  mensaje_en: string | null;
  productos: { id: string; titulo: string; precio: number }[];
  cuenta: {
    id: string; nombre: string | null; usuario: string | null; estado: string; ventas: number; reclamos: number;
    verificada: boolean; anteriores: { revisiones: number; cierres: number };
  };
  medidas: Medida[]; puede_resolver: boolean;
  resolucion: { accion: string; texto: string | null; en: string; por: string | null; es_mia: boolean } | null;
};

const HECHO: Record<string, string> = {
  descartada: 'Se descartaron las denuncias', subasta_ocultada: 'Se ocultó la publicación', subasta_cancelada: 'Se canceló la subasta',
  live_cortado: 'Se cortó el live', producto_sacado: 'Se sacó un producto del live', mensaje_ocultado: 'Se ocultó el mensaje',
  en_revision: 'Se puso la cuenta en revisión', baneada: 'Se cerró la cuenta', persona_silenciada: 'Se silenció a quien lo escribió',
};
const ESTADOS: Record<string, [string, typeof Eye, boolean?]> = {
  activa: ['Visible', Eye], visible: ['Visible', Eye], oculta: ['Oculta', EyeOff], oculto: ['Oculto', EyeOff],
  frenada: ['Frenada', CirclePause], cancelada: ['Cancelada', Ban], vendida: ['Vendida', Check], finalizada: ['Terminada', Check],
  en_vivo: ['En vivo ahora', Radio, true], finalizado: ['Terminado', Check],
};
const QUE: Record<TipoDenuncia, string> = { subasta: 'Publicación', live: 'Live', mensaje: 'Mensaje', cuenta: 'Cuenta' };
const LA: Record<TipoDenuncia, string> = { subasta: 'La publicación', live: 'El live', mensaje: 'El mensaje', cuenta: 'La cuenta' };
const QUIEN: Record<TipoDenuncia, string> = { subasta: 'Quién vende', live: 'Quién vende', mensaje: 'Quién lo escribió', cuenta: 'Sobre esta cuenta' };
const enlace = 'inline-flex min-h-11 items-center text-sm font-bold underline';
const personas = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`;

function Estado({ tipo, estado }: { tipo: TipoDenuncia; estado: string | null }) {
  if (!estado) return null;
  if (tipo === 'cuenta') return <EstadoCuenta estado={estado} nombre={estado === 'baneada' ? 'Cerrada' : undefined} />;
  const [texto, Icono, fuerte] = ESTADOS[estado] ?? [estado.replaceAll('_', ' '), Info];
  return <Etiqueta fuerte={fuerte}><Icono size={14} aria-hidden="true" />{texto}</Etiqueta>;
}

function Figura({ foto, nombre }: { foto?: string | null; nombre: string | null }) {
  return foto ? <img src={foto} alt="" className="size-12 shrink-0 rounded-xl object-cover" /> : (
    <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-remata-surface-muted text-sm font-bold">
      {iniciales(nombre ?? '') || '?'}
    </span>
  );
}

/** Ya viene ordenada: primero lo que está en vivo; después, lo que denunció más gente. */
export function ListaDenuncias({ filas, resueltas, abierta, ahora }: {
  filas: FilaDenuncia[]; resueltas: boolean; abierta: { tipo: TipoDenuncia; id: string; resolucion: string | null } | null; ahora: number;
}) {
  return (
    <ul className="lg:overflow-hidden lg:rounded-2xl lg:border lg:border-remata-line">
      {filas.map((d) => {
        const quien = d.denunciado || 'Cuenta sin nombre';
        const esta = abierta?.tipo === d.tipo && abierta.id === d.objetivo_id && abierta.resolucion === d.resolucion_id;
        return (
          <li key={d.resolucion_id ?? d.tipo + d.objetivo_id} className="border-b border-remata-line lg:last:border-b-0">
            <Link href={rutaDenuncias(resueltas, { tipo: d.tipo, id: d.objetivo_id, resolucion: d.resolucion_id })} aria-current={esta ? 'true' : undefined}
              className={`flex min-h-14 gap-3 border-l-4 px-3 py-3 [overflow-wrap:anywhere] ${esta ? 'border-remata-accent bg-remata-surface-soft' : 'border-transparent'}`}>
              <Figura foto={d.foto} nombre={quien} />
              <span className="grid min-w-0 justify-items-start gap-1">
                <b className="line-clamp-2">{d.tipo === 'live' ? `Live de ${quien}` : d.tipo === 'mensaje' ? `“${d.titulo}”` : d.titulo}</b>
                <span className="text-sm text-remata-secondary">
                  {[d.tipo === 'mensaje' ? `Mensaje de ${quien}` : QUE[d.tipo], personas(d.personas),
                    d.resuelta_en ? fechaCorta(d.resuelta_en) : `desde hace ${duracion(ahora - Date.parse(d.desde))}`].join(' · ')}
                </span>
                {d.accion ? <Etiqueta>{HECHO[d.accion] ?? d.accion}</Etiqueta> : <Estado tipo={d.tipo} estado={d.estado} />}
              </span>
            </Link>
          </li>
        );
      })}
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

function opcionDe(medida: Medida, tipo: TipoDenuncia, corto: string): { titulo: string; detalle: string } {
  switch (medida) {
    case 'ocultar': return tipo === 'mensaje'
      ? { titulo: 'Ocultar el mensaje', detalle: 'Deja de verse en el chat. No se puede deshacer.' }
      : { titulo: 'Ocultar la publicación', detalle: 'Deja de verse y nadie puede pujar. Se puede volver a mostrar.' };
    case 'silenciar': return { titulo: `Ocultarlo y silenciar a ${corto}`, detalle: '24 horas, en todos los lives' };
    case 'cancelar': return { titulo: 'Cancelar la subasta', detalle: 'Se cierra sin ganador. No se puede deshacer.' };
    case 'cortar': return { titulo: 'Cortar el live', detalle: 'La transmisión termina para todos. No se puede deshacer.' };
    case 'sacar_producto': return { titulo: 'Sacar un producto', detalle: 'El live sigue sin ese producto.' };
    case 'revisar_cuenta': return { titulo: 'Poner la cuenta en revisión', detalle: `${corto} no puede usar su cuenta mientras tanto y sus subastas se frenan.` };
    case 'cerrar_cuenta': return { titulo: 'Cerrar la cuenta', detalle: `${corto} no va a poder volver a entrar. Es lo más grave.` };
  }
}

function Decidir({ d, descartar, corto, ocupado, error, onCerrar, onSi }: {
  d: Denuncia; descartar: boolean; corto: string; ocupado: boolean; error: string;
  onCerrar(): void; onSi(medida: Medida | 'descartar', texto: string, producto: string | null): void;
}) {
  const medidas = posibles(d);
  const [medida, setMedida] = useState<Medida | null>(medidas.length === 1 ? medidas[0] : null);
  const [producto, setProducto] = useState('');
  const [texto, setTexto] = useState('');
  const [falta, setFalta] = useState('');
  const campo = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const opcion = medida && opcionDe(medida, d.tipo, corto);

  function mandar() {
    const limpio = texto.trim();
    if (!descartar) {
      if (!medida) return setFalta('Elegí una medida.');
      if (medida === 'sacar_producto' && !producto) return setFalta('Elegí qué producto sacar.');
      if (!limpio) {
        setFalta('Escribí el motivo antes de seguir.');
        return campo.current?.focus();
      }
    }
    setFalta('');
    onSi(descartar ? 'descartar' : medida!, limpio, medida === 'sacar_producto' ? producto : null);
  }

  return (
    <Dialogo ocupado={ocupado} onCerrar={onCerrar}
      titulo={descartar ? (d.personas === 1 ? '¿Descartar la denuncia?' : `¿Descartar las ${d.personas} denuncias?`) : `¿Qué hacemos con ${ESTO[d.tipo]}?`}>
      <form noValidate className="flex flex-col gap-4 [overflow-wrap:anywhere]" onSubmit={(e) => { e.preventDefault(); mandar(); }}>
        {descartar ? (
          <ul className="grid gap-1.5 text-sm">
            {[`${LA[d.tipo]} sigue como está.`, `A ${corto} no le avisamos nada.`, 'Si alguien más denuncia, vuelve a aparecer.'].map((t) => (
              <li key={t} className="flex gap-2"><Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />{t}</li>
            ))}
          </ul>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-bold">Medida</legend>
              {medidas.map((m) => (
                <Opcion key={m} grupo={`${id}-medida`} {...opcionDe(m, d.tipo, corto)} elegida={medida === m} disabled={ocupado}
                  onElegir={() => { setMedida(m); setFalta(''); }} />
              ))}
            </fieldset>
            {medida === 'sacar_producto' && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 font-bold">¿Qué producto?</legend>
                {d.productos.map((p) => (
                  <Opcion key={p.id} grupo={`${id}-producto`} titulo={p.titulo} detalle={formatPrecio(p.precio, 'BOB')}
                    elegida={producto === p.id} disabled={ocupado} onElegir={() => { setProducto(p.id); setFalta(''); }} />
                ))}
              </fieldset>
            )}
          </>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id}>
            <b>{descartar ? 'Nota para el equipo' : 'Motivo (obligatorio)'}</b>
            {descartar && <span className="text-remata-secondary"> (opcional)</span>}
          </label>
          <textarea id={id} ref={campo} value={texto} maxLength={500} readOnly={ocupado} aria-describedby={descartar ? undefined : `${id}-ayuda`}
            placeholder={descartar ? '¿Por qué se descarta?' : 'Explicá qué pasó con palabras simples'}
            onChange={(e) => { setTexto(e.target.value); setFalta(''); }}
            className="min-h-24 w-full resize-y rounded-2xl border border-remata-control-outline p-3" />
          {!descartar && <p id={`${id}-ayuda`} className="text-sm text-remata-secondary">{corto} va a leer esto tal cual.</p>}
        </div>
        {!descartar && <Nota>No nombres a quienes denunciaron.</Nota>}
        {(falta || error) && <p role="alert" className="text-sm font-semibold text-remata-red-live">{falta || error}</p>}
        <button type="submit" className={principal} disabled={ocupado}>
          {ocupado ? 'Enviando…' : descartar ? 'Sí, descartar' : opcion?.titulo ?? 'Tomar la medida'}
        </button>
        <button type="button" className={secundario} disabled={ocupado} onClick={onCerrar}>No, volver</button>
      </form>
    </Dialogo>
  );
}

/** Sin productos para sacar, esa medida no sirve. */
const posibles = (d: Denuncia) => d.medidas.filter((m) => m !== 'sacar_producto' || d.productos.length > 0);
const cuantas = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : '');

export function DetalleDenuncia({ denuncia: d, ahora }: { denuncia: Denuncia; ahora: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<'medida' | 'descartar' | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState<'no' | 'mandado' | 'guardado' | 'descartado'>('no');
  const enviando = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const c = d.cuenta;
  const nombre = c.nombre || (c.usuario ? `@${c.usuario}` : 'Cuenta sin nombre');
  const corto = nombreCorto(nombre);
  const r = d.resolucion;
  const pendiente = !r;
  const guardado = intento === 'guardado' || intento === 'descartado';
  const noSalio = intento === 'mandado' && !!r && !r.es_mia;

  // Al resolverse desaparecen el diálogo y los botones: el foco va al título.
  const antes = useRef(pendiente);
  useEffect(() => {
    if (antes.current && !pendiente) { setAbierto(null); setTimeout(() => titulo.current?.focus()); }
    antes.current = pendiente;
  }, [pendiente]);

  const abrir = (que: 'medida' | 'descartar') => { setError(''); setIntento('no'); setAbierto(que); };

  async function decidir(medida: Medida | 'descartar', texto: string, producto: string | null) {
    if (enviando.current) return;
    enviando.current = true;
    setOcupado(true);
    setError('');
    setIntento('mandado');
    const res = await resolverDenuncias({ tipo: d.tipo, id: d.objetivo_id, medida, texto, hasta: d.hasta, producto });
    if (res.ok) { setIntento(medida === 'descartar' ? 'descartado' : 'guardado'); setAbierto(null); }
    else setError(res.error);
    // Lo que se ve pudo quedar viejo. Sin respuesta no: actualizar sin conexión sacaría la página con lo escrito.
    if (res.ok || res.codigo !== null) router.refresh();
    enviando.current = false;
    setOcupado(false);
  }

  const dato = (que: string, cuanto: string) => (
    <div><dt className="text-sm text-remata-secondary">{que}</dt><dd className="font-bold">{cuanto}</dd></div>
  );
  const encabezado = d.tipo === 'live' ? `Live de ${nombre}` : d.tipo === 'mensaje' ? `Mensaje de ${nombre}` : d.tipo === 'cuenta' ? nombre : d.titulo;
  const detalle = d.subasta ? `Subasta de ${nombre} · ${formatPrecio(d.subasta.precio, d.subasta.moneda)} · ${d.subasta.pujas} ${d.subasta.pujas === 1 ? 'puja' : 'pujas'}`
    : d.tipo === 'live' ? d.live?.titulo ?? d.titulo
      : d.tipo === 'mensaje' ? [d.live && `En el live de ${d.live.vendedor ?? 'una cuenta sin nombre'}`, d.mensaje_en && cuando(d.mensaje_en, ahora, ', ')].filter(Boolean).join(' · ')
        : c.usuario ? `@${c.usuario}` : '';

  return (
    <section aria-label={`Denuncias: ${encabezado}`} className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere] lg:rounded-2xl lg:border lg:border-remata-line lg:p-4">
      <header className="flex items-start gap-3">
        <Figura foto={d.subasta?.foto} nombre={nombre} />
        <div className="grid min-w-0 justify-items-start gap-1">
          <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold focus:outline-none">{encabezado}</h2>
          <p className="text-sm text-remata-secondary">{detalle}</p>
          <Estado tipo={d.tipo} estado={d.estado} />
        </div>
      </header>
      {noSalio && (
        <div role="alert"><Nota><b>{r.por ?? 'Otra persona'} ya resolvió estas denuncias.</b> Tu decisión no se guardó.</Nota></div>
      )}
      <p role="status" className={guardado && pendiente ? 'rounded-2xl bg-remata-surface-muted px-4 py-3' : 'sr-only'}>
        {!guardado ? '' : !pendiente ? 'Guardamos tu decisión.'
          : `${intento === 'descartado' ? 'Descartamos las que leíste' : 'Guardamos tu decisión'}. Mientras tanto llegaron otras.`}
      </p>
      {r && (
        <div className="rounded-2xl bg-remata-surface-muted p-3">
          <p className="text-sm font-bold">{HECHO[r.accion] ?? r.accion} · {cuando(r.en, ahora, ', ')}{r.por && ` · ${r.por}`}</p>
          {r.texto && <p>{r.texto}</p>}
        </div>
      )}
      {d.tipo === 'mensaje' && (
        <div className="rounded-2xl bg-remata-surface-muted p-3">
          <h3 className="text-sm font-bold">Lo que escribió</h3>
          <p className="whitespace-pre-line">{d.titulo}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-x-4">
        {d.tipo === 'subasta' && <Link href={`/subastas/${d.objetivo_id}` as Route} className={enlace}>Ver la publicación</Link>}
        {d.live && <Link href={`/lives/${d.live.id}` as Route} className={enlace}>Ver el live</Link>}
        <Link href={`/admin/cuentas?id=${c.id}` as Route} className={enlace}>Ver la cuenta</Link>
      </div>
      <div>
        <h3 className="font-bold">
          {personas(d.personas)} {d.tipo === 'live' || d.tipo === 'mensaje' ? 'lo' : 'la'} {d.personas === 1 ? 'denunció' : 'denunciaron'}
        </h3>
        <dl>
          {d.motivos.map((m) => (
            <div key={m.motivo} className="flex justify-between gap-4 border-b border-remata-line py-2">
              <dt>{nombreMotivo(d.tipo, m.motivo)}</dt><dd className="font-bold tabular-nums">{m.total}</dd>
            </div>
          ))}
        </dl>
      </div>
      {!!d.dichos.length && (
        <ul aria-label="Lo que contaron" className="grid gap-3">
          {d.dichos.map((x, i) => (
            <li key={i} className="border-l-4 border-remata-line pl-3">
              <p className="whitespace-pre-line">{x.texto}</p>
              <p className="text-sm text-remata-secondary">{x.nombre || 'Cuenta sin nombre'} · {cuando(x.creado_en, ahora, ', ')}</p>
            </li>
          ))}
        </ul>
      )}
      {d.sin_detalle > 0 && (
        <p className="text-sm text-remata-secondary">
          {d.dichos.length > 0 && (d.sin_detalle === 1 ? 'Otra ' : 'Otras ')}{d.dichos.length > 0 && d.sin_detalle === 1 ? 'persona' : personas(d.sin_detalle)}{' '}
          {d.sin_detalle === 1 ? 'eligió' : 'eligieron'} un motivo sin escribir nada.
        </p>
      )}
      <h3 className="font-bold">{QUIEN[d.tipo]}</h3>
      <dl className="grid grid-cols-2 gap-3">
        {dato('Ventas terminadas', String(c.ventas))}
        {dato('Reclamos abiertos', String(c.reclamos))}
        {dato('Identidad', c.verificada ? 'Verificada' : 'Sin verificar')}
        {dato('Decisiones anteriores', [cuantas(c.anteriores.revisiones, 'revisión', 'revisiones'), cuantas(c.anteriores.cierres, 'cierre', 'cierres')]
          .filter(Boolean).join(' · ') || 'Ninguna')}
      </dl>
      {r ? (
        <div className="flex flex-wrap gap-x-4">
          {intento !== 'no' && <Link href={rutaDenuncias(false)} className={enlace}>Ver pendientes</Link>}
          <Link href={'/admin/historial' as Route} className={enlace}>Ver en el historial</Link>
        </div>
      ) : d.puede_resolver ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:[&>button]:w-auto">
          {posibles(d).length > 0 && <button type="button" className={principal} onClick={() => abrir('medida')}>Tomar una medida</button>}
          <button type="button" className={secundario} onClick={() => abrir('descartar')}>Descartar</button>
        </div>
      ) : <Nota>Es de alguien del equipo de Remata: solo el <b>Dueño</b> puede decidir.</Nota>}
      {abierto && pendiente && (
        <Decidir d={d} descartar={abierto === 'descartar'} corto={corto} ocupado={ocupado} error={error}
          onCerrar={() => setAbierto(null)} onSi={(m, t, p) => void decidir(m, t, p)} />
      )}
    </section>
  );
}
