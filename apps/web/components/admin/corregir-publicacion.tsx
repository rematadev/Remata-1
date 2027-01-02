'use client';

import { ChevronLeft, EyeOff, Gavel, Info } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { Bloque, Cambios, fotosQuitadas, quedanFotos, type Valores } from '@/components/moderacion/cambios';
import { FotoQuitada } from '@/components/moderacion/foto-quitada';
import { fechaCorta } from '@/lib/admin/textos';
import { CATEGORIAS, esSubcategoriaDe, getSubcategorias } from '@/lib/categorias/catalogo';
import { consultar } from '@/lib/moderacion/acciones';
import { Dialogo, nombreCorto } from './comun';

type Detalle = {
  titulo: string; descripcion: string; categoria: string; subcategoria: string; fotos: string[];
  pujas: number; postores: number; estado: string; vendedor: { id: string; nombre: string | null };
  leido: string; puede_corregir: boolean;
  correcciones: {
    en: string; por: string | null; motivo: string; antes: Valores; despues: Valores;
    fotos_quitadas: { url: string; ruta_copia: string | null; copiada: boolean }[];
  }[];
};
/** Solo lo que la persona tocó: lo demás muestra siempre lo que hay en la base. */
export type Borrador = Valores & { quitar: string[]; motivo: string; sinConfirmar?: boolean };

type Respuesta = { ok?: boolean; codigo?: string; avisados?: number } | null;

const ERRORES: Record<string, string> = {
  NO_AUTORIZADO: 'No podés hacer esto. Revisá que sigas teniendo el permiso.',
  MOTIVO_INVALIDO: 'Escribí un motivo de 1 a 500 caracteres.',
  NO_ENCONTRADA: 'Ya no encontramos esta subasta.',
  ES_PROPIA: 'No podés actuar sobre lo tuyo: lo tiene que hacer otra persona del equipo.',
  ES_DEL_EQUIPO: 'Es de alguien del equipo: solo el Dueño puede actuar.',
  ESTADO_INVALIDO: 'Esta subasta ya terminó o fue cancelada: no se puede corregir.',
  TITULO_INVALIDO: 'El título tiene que tener entre 5 y 120 caracteres.',
  DESCRIPCION_INVALIDA: 'La descripción tiene que tener entre 10 y 2000 caracteres.',
  CATEGORIA_INVALIDA: 'Elegí una categoría y una subcategoría que correspondan.',
  FOTOS_INVALIDAS: 'Una de esas fotos ya no está en la publicación.',
  ULTIMA_FOTO: 'La publicación no puede quedar sin fotos.',
};
const SIN_CONFIRMAR = 'No pudimos confirmar si se guardó. Lo que escribiste sigue acá: tocá «Guardar los cambios» de nuevo.';
const VACIO: Borrador = { quitar: [], motivo: '' };
const campo = 'min-h-12 w-full min-w-0 rounded-2xl border border-remata-control-outline bg-white px-3.5 py-2.5 font-normal';
const etiqueta = 'flex min-w-0 flex-col gap-1.5 font-bold';
const alerta = 'text-sm font-semibold text-remata-red-live';

// Como la base: las puntas y los saltos de línea del navegador no cuentan.
const limpio = (t: string) => t.replace(/\r\n/g, '\n').trim();

function cambiosDe(p: Detalle, b: Borrador) {
  const antes: Valores = {};
  const despues: Valores = {};
  const anotar = (clave: keyof Valores, nuevo: string | undefined) => {
    if (nuevo === undefined || limpio(nuevo) === limpio(p[clave])) return;
    antes[clave] = p[clave];
    despues[clave] = limpio(nuevo);
  };
  anotar('titulo', b.titulo);
  anotar('descripcion', b.descripcion);
  anotar('categoria', b.categoria);
  anotar('subcategoria', b.subcategoria);
  const quitar = b.quitar.filter((f) => p.fotos.includes(f));
  return { antes, despues, quitar, hay: quitar.length > 0 || Object.keys(despues).length > 0 };
}

export function CorregirPublicacion({ subastaId, borrador, onBorrador, onCerrar, onGuardado, onRefrescar, onOcultar }: {
  subastaId: string;
  /** Para no perder lo escrito si se vuelve atrás. */
  borrador?: Borrador; onBorrador(b: Borrador): void;
  onCerrar(): void; onGuardado(texto: string): void; onRefrescar(): void; onOcultar?(): void;
}) {
  const [publicacion, setPublicacion] = useState<Detalle | null>(null);
  const [fallo, setFallo] = useState(false);
  const [b, setB] = useState<Borrador>(borrador ?? VACIO);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  const leer = useCallback(async () => {
    setFallo(false);
    try {
      const data = await consultar('publicacion_admin', { p_subasta_id: subastaId }) as { ok?: boolean; publicacion?: Detalle } | null;
      if (data?.ok && data.publicacion) {
        setPublicacion(data.publicacion);
        return data.publicacion;
      }
    } catch {
      // Se avisa abajo.
    }
    setFallo(true);
    return null;
  }, [subastaId]);
  useEffect(() => {
    titulo.current?.focus();
    void leer();
  }, [leer]);

  const escribir = (cambios: Partial<Borrador>) => {
    const nuevo = { ...b, ...cambios };
    setB(nuevo);
    onBorrador(nuevo);
    setError('');
  };

  const p = publicacion;
  const encabezado = (
    <>
      <button type="button" onClick={onCerrar} className="inline-flex min-h-11 w-max items-center gap-1.5 text-sm font-bold underline lg:hidden">
        <ChevronLeft size={20} aria-hidden="true" />Volver a la publicación
      </button>
      <h3 ref={titulo} tabIndex={-1} className="font-bold">Corregir esta publicación</h3>
    </>
  );
  const marco = '@container flex min-w-0 flex-col gap-4 rounded-2xl border border-remata-line bg-white p-4 text-remata-ink [overflow-wrap:anywhere]';
  if (!p) {
    return (
      <section className={marco}>
        {encabezado}
        {fallo ? <p role="alert" className={alerta}>No pudimos cargar la publicación.</p> : <p role="status">Cargando…</p>}
        {fallo && <button type="button" className={secundario} onClick={() => void leer()}>Reintentar</button>}
        <button type="button" className={secundario} onClick={onCerrar}>No, volver</button>
      </section>
    );
  }

  const valor = (clave: keyof Valores) => b[clave] ?? p[clave];
  const { antes, despues, quitar, hay } = cambiosDe(p, b);
  const quedan = p.fotos.length - quitar.length;
  const vendedor = p.vendedor.nombre ? nombreCorto(p.vendedor.nombre) : 'Quien vende';
  // Oculta o frenada, las pujas no siguen en pie y la base no avisa.
  const avisa = p.postores > 0 && p.estado !== 'oculta' && p.estado !== 'frenada';
  const personas = p.postores === 1 ? '1 persona pujó. Le avisamos qué cambió.' : `${p.postores} personas pujaron. Les avisamos qué cambió.`;
  const subcategoria = valor('subcategoria');

  function revisar() {
    const mal = !hay ? 'No hay nada para cambiar.'
      : despues.titulo !== undefined && (despues.titulo.length < 5 || despues.titulo.length > 120) ? ERRORES.TITULO_INVALIDO
      : despues.descripcion !== undefined && (despues.descripcion.length < 10 || despues.descripcion.length > 2000) ? ERRORES.DESCRIPCION_INVALIDA
      : (despues.categoria !== undefined || despues.subcategoria !== undefined) && !esSubcategoriaDe(valor('categoria'), subcategoria) ? ERRORES.CATEGORIA_INVALIDA
      : quitar.length && !quedan ? ERRORES.ULTIMA_FOTO
      : !b.motivo.trim() ? 'Escribí el motivo antes de seguir.' : '';
    setError(mal);
    if (!mal) setConfirmar(true);
  }

  // La base dice que lo leído quedó viejo: se trae lo nuevo sin pisar lo escrito.
  async function releer() {
    const antesSinConfirmar = b.sinConfirmar;
    const nueva = await leer();
    setConfirmar(false);
    if (!nueva) return setError('La publicación cambió y no pudimos traer la versión nueva.');
    const sigue = cambiosDe(nueva, b).hay;
    setError(sigue
      ? 'La publicación cambió mientras la corregías. Trajimos la versión nueva y conservamos lo que escribiste: revisá los cambios antes de guardar.'
      : antesSinConfirmar ? 'Se había guardado: tus cambios ya están en la publicación. No hace falta hacer nada más.'
      : 'La publicación ya está como la querías: no hay nada más para guardar.');
  }

  async function guardar() {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    setError('');
    let r = null as Respuesta;
    try {
      r = await consultar('corregir_publicacion_admin', {
        p_subasta_id: subastaId, p_titulo: despues.titulo ?? null, p_descripcion: despues.descripcion ?? null,
        p_categoria: despues.categoria ?? null, p_subcategoria: despues.subcategoria ?? null,
        p_fotos_quitar: quitar.length ? quitar : null, p_motivo: b.motivo.trim(), p_leido: p!.leido,
      }) as Respuesta;
    } catch {
      console.error('moderación: la corrección no se confirmó');
    }
    onRefrescar();
    if (r?.ok) {
      const n = r.avisados ?? 0;
      onGuardado(`Guardamos los cambios.${n ? ` Avisamos a ${n === 1 ? '1 persona que pujó' : `${n} personas que pujaron`}.` : ''}`);
    } else if (r?.codigo === 'CAMBIO' || r?.codigo === 'SIN_CAMBIOS') {
      await releer();
    } else if (r?.codigo && ERRORES[r.codigo]) {
      setError(ERRORES[r.codigo]);
    } else {
      escribir({ sinConfirmar: true });
      setError(SIN_CONFIRMAR);
    }
    ocupado.current = false;
    setEnviando(false);
  }

  return (
    <section className={marco}>
      {encabezado}
      {!p.puede_corregir ? <p role="status">Ya no se puede corregir esta publicación.</p> : (
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); revisar(); }}>
          {p.pujas > 0 && (
            <p className="flex gap-2.5 rounded-2xl bg-remata-surface-ice px-3.5 py-3 text-sm">
              <Info size={20} aria-hidden="true" className="shrink-0" />
              <span>
                <b>Ya tiene {p.pujas === 1 ? '1 puja' : `${p.pujas} pujas`}.</b>{' '}
                {avisa && `A quienes pujaron les avisamos qué se corrigió (${p.postores === 1 ? '1 persona' : `${p.postores} personas`}); las pujas siguen en pie. `}
                Si cambia lo que se vende, no la corrijas: cancelá la subasta.
              </span>
            </p>
          )}
          <div className="grid items-start gap-4 @2xl:grid-cols-2">
            <div className="grid min-w-0 gap-3.5">
              <label className={etiqueta}>Título
                <input value={valor('titulo')} maxLength={120} className={campo} onChange={(e) => escribir({ titulo: e.target.value })} />
              </label>
              <label className={etiqueta}>Descripción
                <textarea value={valor('descripcion')} maxLength={2000} rows={4} className={campo} onChange={(e) => escribir({ descripcion: e.target.value })} />
              </label>
              <div className="grid gap-3 @sm:grid-cols-2">
                <label className={etiqueta}>Categoría
                  <select value={valor('categoria')} className={campo}
                    onChange={(e) => escribir({ categoria: e.target.value, subcategoria: e.target.value === p.categoria ? p.subcategoria : '' })}>
                    {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
                <label className={etiqueta}>Subcategoría
                  <select value={subcategoria} className={campo} onChange={(e) => escribir({ subcategoria: e.target.value })}>
                    {!subcategoria && <option value="">Elegí una</option>}
                    {getSubcategorias(valor('categoria')).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <div className="grid min-w-0 gap-3.5">
              <fieldset className="grid min-w-0 gap-2">
                <legend className="mb-2 font-bold">Fotos</legend>
                <ul className="flex flex-wrap gap-2.5">
                  {p.fotos.map((foto, i) => {
                    const fuera = quitar.includes(foto);
                    return (
                      <li key={foto} className="grid w-24 gap-1">
                        <img src={foto} alt={`Foto ${i + 1}`} className={`size-24 rounded-2xl bg-remata-surface-soft object-cover ${fuera ? 'opacity-35' : ''}`} />
                        <button type="button" aria-label={`${fuera ? 'Dejarla' : 'Quitar'}: foto ${i + 1}`} disabled={!fuera && quedan <= 1}
                          className="min-h-11 rounded-full border border-remata-control-outline px-1.5 text-sm font-bold disabled:cursor-not-allowed disabled:border-dashed disabled:bg-remata-surface-soft disabled:text-remata-secondary"
                          onClick={() => escribir({ quitar: fuera ? quitar.filter((f) => f !== foto) : [...quitar, foto] })}>
                          {fuera ? 'Dejarla' : 'Quitar'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!!quitar.length && <p role="status" className="text-sm text-remata-secondary">Se va a quitar {quitar.length === 1 ? '1 foto' : `${quitar.length} fotos`}.</p>}
                {quedan <= 1 && (
                  <p className="flex gap-2.5 rounded-2xl bg-remata-surface-ice px-3.5 py-3 text-sm">
                    <Info size={20} aria-hidden="true" className="shrink-0" />
                    {p.fotos.length === 1
                      ? 'Es la única foto y una publicación no puede quedar sin fotos. Si no sirve, ocultá la publicación.'
                      : 'Tiene que quedar al menos una foto.'}
                  </p>
                )}
                {p.fotos.length === 1 && onOcultar && (
                  <button type="button" className={`${secundario} inline-flex items-center justify-center gap-2`} onClick={onOcultar}>
                    <EyeOff size={18} aria-hidden="true" />Ocultar la publicación
                  </button>
                )}
              </fieldset>
              <label className={etiqueta}>Motivo (obligatorio)
                <textarea value={b.motivo} maxLength={500} rows={3} className={campo} onChange={(e) => escribir({ motivo: e.target.value })} />
              </label>
              <p className="text-sm text-remata-secondary">{vendedor} va a leer esto tal cual.</p>
            </div>
          </div>
          {error && !confirmar && <p role="alert" className={alerta}>{error}</p>}
          <div className="flex flex-col gap-2.5 @sm:flex-row">
            <button type="submit" className={principal}>Revisar los cambios</button>
            <button type="button" className={secundario} onClick={onCerrar}>No, volver</button>
          </div>
        </form>
      )}
      {!p.puede_corregir && <button type="button" className={secundario} onClick={onCerrar}>No, volver</button>}

      {p.correcciones.length > 0 && (
        <section aria-label="Correcciones anteriores" className="grid gap-3 border-t border-remata-line pt-3">
          <h4 className="font-bold">Correcciones anteriores</h4>
          {p.correcciones.map((c) => (
            <article key={c.en} className="grid gap-2">
              <p className="text-sm text-remata-secondary">{fechaCorta(c.en)}{c.por && ` · ${c.por}`} · “{c.motivo}”</p>
              <Cambios antes={c.antes} despues={c.despues}>
                {!!c.fotos_quitadas.length && (
                  <Bloque titulo={fotosQuitadas(c.fotos_quitadas.length)}>
                    {c.fotos_quitadas.map((f) => f.copiada && f.ruta_copia ? <FotoQuitada key={f.url} ruta={f.ruta_copia} /> : null)}
                  </Bloque>
                )}
              </Cambios>
            </article>
          ))}
        </section>
      )}

      {confirmar && (
        <Dialogo titulo="¿Guardamos estos cambios?" ocupado={enviando} onCerrar={() => setConfirmar(false)}>
          <Cambios antes={antes} despues={despues}>
            {!!quitar.length && (
              <Bloque titulo={fotosQuitadas(quitar.length)}>
                <span className="flex flex-wrap items-center gap-2">
                  {quitar.map((f) => <img key={f} src={f} alt="" className="size-14 rounded-xl object-cover" />)}
                  {quedanFotos(quedan)}
                </span>
              </Bloque>
            )}
          </Cambios>
          {avisa && (
            <p className="flex gap-2.5 rounded-2xl bg-remata-surface-ice px-3.5 py-3 text-sm">
              <Gavel size={20} aria-hidden="true" className="shrink-0" />{personas}
            </p>
          )}
          {error && <p role="alert" className={alerta}>{error}</p>}
          <button type="button" className={principal} disabled={enviando} onClick={() => void guardar()}>
            {enviando ? 'Enviando…' : 'Guardar los cambios'}
          </button>
          <button type="button" className={secundario} disabled={enviando} onClick={() => setConfirmar(false)}>Seguir corrigiendo</button>
        </Dialogo>
      )}
    </section>
  );
}
