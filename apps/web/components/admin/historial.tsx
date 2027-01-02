'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { useState } from 'react';
import { secundario } from '@/components/cobros/comun';
import { fechaCorta, nombreAccion } from '@/lib/admin/textos';
import { consultar } from '@/lib/moderacion/acciones';

export type Evento = {
  id: number; actor_id: string; objetivo_id: string; objetivo_tipo: string; accion: string; motivo: string;
  creado_en: string; actor_nombre: string | null; sobre: string | null;
};

const POR_PAGINA = 100;
const TIPOS: Record<string, string> = {
  cuenta: 'Cuenta', equipo: 'Cuenta', publicacion: 'Publicación', subasta: 'Subasta', live: 'Live', mensaje: 'Mensaje en el live',
  live_producto: 'Producto en un live', orden: 'Orden', pago: 'Pago', qr: 'QR de', verificacion: 'Identidad de', apelacion: 'Apelación de',
  denuncia: 'Denuncias sobre', correccion: 'Publicación', silencio: 'Chats de', perfil: 'Perfil de', tienda: 'Tienda de',
  calificacion: 'Calificación de',
};

export function Historial({ inicial, args, filtrado }: { inicial: Evento[]; args: Record<string, unknown>; filtrado: boolean }) {
  const [filas, setFilas] = useState(inicial);
  const [hayMas, setHayMas] = useState(inicial.length === POR_PAGINA);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(false);

  async function cargarMas() {
    setCargando(true);
    setError(false);
    try {
      const nuevas = await consultar('historial_admin', { ...args, p_antes_de: filas.at(-1)!.id }) as Evento[];
      setFilas([...filas, ...nuevas]);
      setHayMas(nuevas.length === POR_PAGINA);
    } catch {
      setError(true);
    }
    setCargando(false);
  }

  if (!filas.length) {
    return filtrado ? (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-remata-line p-5 text-center">
        <p className="font-bold">No hay acciones con ese filtro</p>
        <Link href={'/admin/historial' as Route} className={secundario}>Quitar filtros</Link>
      </div>
    ) : <p>Todavía no hay acciones registradas.</p>;
  }
  return (
    <div className="flex flex-col gap-3 [overflow-wrap:anywhere]">
      <ul className="flex flex-col gap-3">
        {filas.map((e) => (
          <li key={e.id} className="rounded-2xl border border-remata-line p-3">
            <p className="text-sm text-remata-secondary">{fechaCorta(e.creado_en)} · {e.actor_nombre ?? 'Cuenta sin nombre'}</p>
            <p className="font-bold">{nombreAccion(e.accion)}</p>
            <p>{`${TIPOS[e.objetivo_tipo] ?? 'Sobre'}: ${e.sobre ?? 'ya no está disponible'}`}</p>
            <p className="text-sm text-remata-secondary">
              {/* Las decisiones de quien vende guardan un identificador en vez de un motivo. */}
              {e.accion === 'reiniciar' || e.accion === 'archivar' ? 'Decisión de quien vende.' : `Motivo: “${e.motivo}”`}
            </p>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm font-semibold text-remata-red-live">No pudimos cargar más. Intentá de nuevo.</p>}
      {hayMas && (
        <button type="button" className={secundario} disabled={cargando} onClick={() => void cargarMas()}>
          {cargando ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
      <p className="text-sm text-remata-secondary">El historial no se puede editar ni borrar.</p>
    </div>
  );
}
