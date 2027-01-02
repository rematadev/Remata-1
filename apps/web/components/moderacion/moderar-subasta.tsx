'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CorregirPublicacion, type Borrador } from '@/components/admin/corregir-publicacion';
import { consultar } from '@/lib/moderacion/acciones';
import { DialogoSubasta, type AccionSubasta, type SubastaModerable } from './dialogo-subasta';
import { BotonEquipo, MenuModerar, type Opcion } from './menu-moderar';

type Fila = SubastaModerable & { puede_ocultar: boolean; puede_restaurar: boolean; puede_cancelar: boolean; puede_corregir: boolean };
type Que = AccionSubasta | 'corregir';

const OPCIONES: (Opcion<Que> & { permiso: 'puede_corregir' | 'puede_ocultar' | 'puede_restaurar' | 'puede_cancelar' })[] = [
  { clave: 'corregir', permiso: 'puede_corregir', titulo: 'Corregir la publicación', detalle: 'Título, descripción, categoría o fotos' },
  { clave: 'ocultar', permiso: 'puede_ocultar', titulo: 'Ocultar la subasta', detalle: 'Se puede restaurar después' },
  { clave: 'restaurar', permiso: 'puede_restaurar', titulo: 'Restaurar la subasta', detalle: 'Deja de estar oculta' },
  { clave: 'cancelar', permiso: 'puede_cancelar', titulo: 'Cancelar la subasta', detalle: 'Se termina para siempre', grave: true },
];

/** Se pregunta después de mostrar la página: si falla o no es del equipo, no aparece nada. */
export function ModerarSubasta({ subastaId }: { subastaId: string }) {
  const router = useRouter();
  const [fila, setFila] = useState<Fila | null>(null);
  const [abierto, setAbierto] = useState<'menu' | Que | null>(null);
  const borrador = useRef<Borrador | undefined>(undefined);
  const [hecho, setHecho] = useState('');

  const leer = useCallback(async () => {
    try {
      const data = await consultar('publicaciones_admin', { p_busqueda: subastaId }) as { publicaciones?: Fila[] } | null;
      setFila((antes) => data?.publicaciones?.find((p) => p.subasta_id === subastaId) ?? antes);
    } catch {
      // Sin permiso comprobado no se ofrece nada.
    }
  }, [subastaId]);
  useEffect(() => { void leer(); }, [leer]);

  const opciones = fila ? OPCIONES.filter((o) => fila[o.permiso]) : [];
  if (!fila || (!opciones.length && !abierto && !hecho)) return null;

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-dashed border-remata-ink bg-remata-surface-muted p-3 text-remata-ink">
      <p className="text-sm text-remata-secondary">Solo lo ve el equipo de Remata</p>
      <p role="status" className={hecho ? 'text-sm font-semibold' : 'sr-only'}>{hecho}</p>
      {!!opciones.length && (
        <BotonEquipo onClick={() => { setHecho(''); setAbierto('menu'); }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-remata-ink px-5 font-bold text-white" />
      )}
      {abierto === 'menu' && <MenuModerar<Que> opciones={opciones} onElegir={setAbierto} onCerrar={() => setAbierto(null)} />}
      {abierto === 'corregir' && (
        <CorregirPublicacion subastaId={subastaId} borrador={borrador.current} onBorrador={(b) => { borrador.current = b; }}
          onCerrar={() => setAbierto(null)} onRefrescar={() => { void leer(); router.refresh(); }}
          onOcultar={fila.puede_ocultar ? () => setAbierto('ocultar') : undefined}
          onGuardado={(texto) => { borrador.current = undefined; setHecho(texto); setAbierto(null); }} />
      )}
      {abierto && abierto !== 'menu' && abierto !== 'corregir' && (
        <DialogoSubasta accion={abierto} subasta={fila} onCerrar={() => setAbierto(null)}
          onRefrescar={() => { void leer(); router.refresh(); }}
          onHecho={(texto) => { setHecho(texto); setAbierto(null); }} />
      )}
    </div>
  );
}
