'use client';

import { Check, CirclePause, CircleX, Eye, EyeOff, Pencil } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { useRef, useState } from 'react';
import { CorregirPublicacion, type Borrador } from '@/components/admin/corregir-publicacion';
import { secundario } from '@/components/cobros/comun';
import { DialogoSubasta, type AccionSubasta, type SubastaModerable } from '@/components/moderacion/dialogo-subasta';
import { fechaBolivia } from '@/lib/fechas';
import { consultar } from '@/lib/moderacion/acciones';
import { formatPrecio } from '@/lib/subastas/format';

export type Publicacion = SubastaModerable & {
  foto: string | null; vendedor_id: string; vendedor_nombre: string | null; vendedor_usuario: string | null;
  motivo: string | null; es_propia: boolean; es_del_equipo: boolean;
  puede_ocultar: boolean; puede_restaurar: boolean; puede_cancelar: boolean; creada_en: string;
  puede_corregir: boolean; corregida_en: string | null;
};
export type Filtros = { q: string; estado: string | null; usuario: string | null };

const POR_PAGINA = 50;
const ESTADOS: Record<string, [string, typeof Check, string]> = {
  activa: ['Activa', Check, 'border-remata-surface-soft bg-remata-surface-soft'],
  oculta: ['Oculta', EyeOff, 'border-remata-surface-soft bg-remata-surface-soft'],
  frenada: ['Frenada', CirclePause, 'border-remata-red-live text-remata-red-live'],
  cancelada: ['Cancelada', CircleX, 'border-remata-red-live bg-remata-red-live text-white'],
  vendida: ['Vendida', Check, 'border-remata-surface-soft bg-remata-surface-soft'],
  finalizada: ['Terminada', Check, 'border-remata-surface-soft bg-remata-surface-soft'],
};
const boton = 'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-bold';
const ACCIONES: { accion: AccionSubasta; permiso: 'puede_ocultar' | 'puede_restaurar' | 'puede_cancelar'; texto: string; Icono: typeof Eye; clase: string }[] = [
  { accion: 'ocultar', permiso: 'puede_ocultar', texto: 'Ocultar', Icono: EyeOff, clase: 'border-remata-control-outline' },
  { accion: 'restaurar', permiso: 'puede_restaurar', texto: 'Restaurar', Icono: Eye, clase: 'border-remata-control-outline' },
  { accion: 'cancelar', permiso: 'puede_cancelar', texto: 'Cancelar subasta', Icono: CircleX, clase: 'border-remata-red-live text-remata-red-live' },
];

function sinAcciones(p: Publicacion) {
  if (p.es_propia) return 'Es tuya: no podés actuar sobre lo tuyo.';
  if (p.es_del_equipo) return 'Es de alguien del equipo: solo el Dueño puede actuar.';
  if (p.estado === 'vendida') return 'Ya tiene una venta: no se cambia.';
  if (p.estado === 'cancelada') return 'No se puede restaurar.';
  return 'No hay acciones para esta publicación.';
}

async function pagina(filtros: Filtros, antesDe: string | null) {
  const data = await consultar('publicaciones_admin', {
    p_busqueda: filtros.q || null, p_estado: filtros.estado, p_usuario_id: filtros.usuario, p_antes_de: antesDe,
  }) as { ok?: boolean; publicaciones?: Publicacion[] } | null;
  if (!data?.ok) throw new Error('sin lista');
  return data.publicaciones ?? [];
}

export function Publicaciones({ inicial, filtros }: { inicial: Publicacion[]; filtros: Filtros }) {
  const [filas, setFilas] = useState(inicial);
  const [hayMas, setHayMas] = useState(inicial.length === POR_PAGINA);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [abierto, setAbierto] = useState<{ accion: AccionSubasta; subasta: Publicacion } | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<string | null>(null);
  const borradores = useRef(new Map<string, Borrador>());
  const botonesCorregir = useRef(new Map<string, HTMLButtonElement>());
  const aviso = useRef<HTMLParagraphElement>(null);
  const pedido = useRef(0);

  async function pedir(arma: () => Promise<{ filas: Publicacion[]; hayMas: boolean }>, falla: string) {
    const mio = (pedido.current += 1);
    setCargando(true);
    setError('');
    try {
      const r = await arma();
      // Gana el pedido más nuevo.
      if (mio !== pedido.current) return;
      setFilas(r.filas);
      setHayMas(r.hayMas);
    } catch {
      if (mio === pedido.current) setError(falla);
    }
    if (mio === pedido.current) setCargando(false);
  }

  const cargarMas = () => pedir(async () => {
    const nuevas = await pagina(filtros, filas.at(-1)!.creada_en);
    return { filas: [...filas, ...nuevas], hayMas: nuevas.length === POR_PAGINA };
  }, 'No pudimos cargar más. Intentá de nuevo.');

  // Después de una acción se relee todo lo que ya estaba a la vista.
  const releer = () => pedir(async () => {
    let todas: Publicacion[] = [];
    let ultima: Publicacion[];
    do {
      ultima = await pagina(filtros, todas.at(-1)?.creada_en ?? null);
      todas = [...todas, ...ultima];
    } while (ultima.length === POR_PAGINA && todas.length < filas.length);
    return { filas: todas, hayMas: ultima.length === POR_PAGINA };
  }, 'No pudimos actualizar la lista. Volvé a cargar la página.');

  const avisar = (texto: string) => {
    setHecho(texto);
    setTimeout(() => aviso.current?.focus());
  };
  const volver = (id: string) => {
    setCorrigiendo(null);
    setTimeout(() => botonesCorregir.current.get(id)?.focus());
  };

  return (
    <div className="flex flex-col gap-3 [overflow-wrap:anywhere]">
      <p ref={aviso} tabIndex={-1} role="status" className={hecho ? 'rounded-2xl bg-remata-surface-muted px-4 py-3 font-semibold' : 'sr-only'}>{hecho}</p>
      {!filas.length && <p>No encontramos publicaciones.</p>}
      <ul className="flex flex-col gap-3">
        {filas.map((p) => {
          const [texto, Icono, clase] = ESTADOS[p.estado] ?? [p.estado, Check, 'border-remata-surface-soft bg-remata-surface-soft'];
          const acciones = ACCIONES.filter((a) => p[a.permiso]);
          const quien = p.vendedor_usuario ? `@${p.vendedor_usuario}` : p.vendedor_nombre ?? 'Sin nombre';
          return (
            <li key={p.subasta_id} className="grid gap-3 rounded-2xl border border-remata-line p-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
              <div className="flex min-w-0 gap-3">
                {p.foto ? <img src={p.foto} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
                  : <span aria-hidden="true" className="size-14 shrink-0 rounded-xl bg-remata-surface-soft" />}
                <div className="flex min-w-0 flex-col gap-1">
                  <Link href={`/subastas/${p.subasta_id}` as Route} className="flex min-h-11 items-center font-bold hover:underline">{p.titulo}</Link>
                  <p className="text-sm text-remata-secondary">
                    <Link href={`/admin/publicaciones?usuario=${p.vendedor_id}` as Route} aria-label={`Ver publicaciones de ${quien}`} className="inline-flex min-h-11 min-w-11 items-center underline">{quien}</Link>
                    {' · '}<b className="text-remata-accent">{formatPrecio(p.precio, p.moneda)}</b>
                    {' · '}{p.total_pujas ? `${p.total_pujas} ${p.total_pujas === 1 ? 'puja' : 'pujas'}` : 'Sin pujas'}
                  </p>
                  <span className={`inline-flex w-max items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${clase}`}>
                    <Icono size={14} aria-hidden="true" />{texto}
                  </span>
                  {p.corregida_en && (
                    <span className="inline-flex w-max items-center gap-1.5 rounded-full bg-remata-surface-ice px-3 py-1 text-xs font-bold">
                      <Pencil size={14} aria-hidden="true" />Corregida el {fechaBolivia(p.corregida_en, { day: 'numeric', month: 'long' })}
                    </span>
                  )}
                  {p.motivo && <p className="text-sm">Motivo: “{p.motivo}”</p>}
                </div>
              </div>
              {acciones.length || p.puede_corregir ? (
                <div className="flex flex-wrap gap-2">
                  {p.puede_corregir && (
                    <button type="button" aria-label={`Corregir: ${p.titulo}`} aria-expanded={corrigiendo === p.subasta_id}
                      ref={(nodo) => { if (nodo) botonesCorregir.current.set(p.subasta_id, nodo); }}
                      className={`${boton} border-remata-ink bg-remata-ink text-white`}
                      onClick={() => { setHecho(''); setCorrigiendo(p.subasta_id); }}>
                      <Pencil size={18} aria-hidden="true" />Corregir
                    </button>
                  )}
                  {acciones.map(({ accion, texto, Icono: I, clase }) => (
                    <button key={accion} type="button" aria-label={`${texto}: ${p.titulo}`} className={`${boton} ${clase}`}
                      onClick={() => { setHecho(''); setAbierto({ accion, subasta: p }); }}>
                      <I size={18} aria-hidden="true" />{texto}
                    </button>
                  ))}
                </div>
              ) : <p className="text-sm text-remata-secondary">{sinAcciones(p)}</p>}
              {corrigiendo === p.subasta_id && (
                <div className="min-w-0 xl:col-span-2">
                  <CorregirPublicacion subastaId={p.subasta_id} borrador={borradores.current.get(p.subasta_id)}
                    onBorrador={(b) => borradores.current.set(p.subasta_id, b)}
                    onCerrar={() => volver(p.subasta_id)} onRefrescar={() => void releer()}
                    onOcultar={p.puede_ocultar ? () => setAbierto({ accion: 'ocultar', subasta: p }) : undefined}
                    onGuardado={(texto) => {
                      borradores.current.delete(p.subasta_id);
                      setCorrigiendo(null);
                      avisar(texto);
                    }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
      {hayMas && (
        <button type="button" className={secundario} disabled={cargando} onClick={() => void cargarMas()}>
          {cargando ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
      {abierto && (
        <DialogoSubasta accion={abierto.accion} subasta={abierto.subasta} onCerrar={() => setAbierto(null)}
          onRefrescar={() => void releer()}
          onHecho={(texto) => {
            setAbierto(null);
            avisar(texto);
          }} />
      )}
    </div>
  );
}
