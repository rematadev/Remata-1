'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { SlidersHorizontal, RotateCcw } from 'lucide-react';
import type { Categoria } from '@/lib/subastas/types';
import { CategoriasFilter } from './categorias-filter';
import { FilterSection } from './filter-section';

type SubastasSidebarProps = {
  categorias: Categoria[];
};

const CONDICIONES_AGRUPADAS = [
  { valor: 'nuevo', label: 'Nuevo', condiciones: ['nuevo_con_etiqueta', 'nuevo_sin_etiqueta'] },
  { valor: 'usado', label: 'Usado', condiciones: ['como_nuevo', 'buen_estado', 'aceptable', 'para_reparar'] },
] as const;

const DURACIONES = [
  { valor: '1h', label: 'Menos de 1 hora' },
  { valor: '6h', label: 'Menos de 6 horas' },
  { valor: '24h', label: 'Menos de 24 horas' },
  { valor: '3d', label: 'Menos de 3 días' },
] as const;

const RANGOS_PRECIO = [
  { valor: '0-50', label: 'Hasta Bs 50' },
  { valor: '50-200', label: 'Bs 50 – 200' },
  { valor: '200-500', label: 'Bs 200 – 500' },
  { valor: '500-1000', label: 'Bs 500 – 1.000' },
  { valor: '1000+', label: 'Más de Bs 1.000' },
] as const;

const CALIFICACIONES = [
  { valor: '4', label: '4 estrellas o más', estrellas: 4 },
  { valor: '3', label: '3 estrellas o más', estrellas: 3 },
  { valor: '2', label: '2 estrellas o más', estrellas: 2 },
] as const;

function Estrellas({ cantidad, max = 5 }: { cantidad: number; max?: number }) {
  return (
    <span className="inline-flex gap-0.5">
      <span className="sr-only">{`${cantidad} de ${max} estrellas`}</span>
      {Array.from({ length: max }, (_, i) => {
        const llena = i < cantidad;
        return (
          <span
            key={i}
            aria-hidden="true"
            data-estado={llena ? 'llena' : 'vacia'}
            className={llena ? 'text-remata-accent' : 'text-remata-secondary'}
          >
            {llena ? '★' : '☆'}
          </span>
        );
      })}
    </span>
  );
}

export function SubastasSidebar({ categorias }: SubastasSidebarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const condicionActiva = searchParams.get('condicion');
  const duracionActiva = searchParams.get('duracion');
  const precioActivo = searchParams.get('precio');
  const calificacionActiva = searchParams.get('calificacion');

  function setFiltro(clave: string, valor: string | null) {
    const params = new URLSearchParams(searchParams.toString());

    if (valor) {
      params.set(clave, valor);
    } else {
      params.delete(clave);
    }

    router.push(`/subastas?${params.toString()}` as Route);
  }

  function toggleFiltro(clave: string, valor: string) {
    const actual = searchParams.get(clave);
    setFiltro(clave, actual === valor ? null : valor);
  }

  const tieneAlgunFiltro =
    condicionActiva ||
    duracionActiva ||
    precioActivo ||
    calificacionActiva ||
    searchParams.get('categoria') ||
    searchParams.get('subcategoria');

  function limpiarTodo() {
    const params = new URLSearchParams();
    const q = searchParams.get('q');
    if (q) params.set('q', q);
    router.push(`/subastas?${params.toString()}` as Route);
  }

  return (
    <aside className="flex flex-col gap-0.5">
      {/* Header del sidebar */}
      <div className="mb-1 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-remata-ink">
          <SlidersHorizontal size={15} strokeWidth={2.5} />
          Filtros
        </div>
        {tieneAlgunFiltro && (
          <button
            type="button"
            onClick={limpiarTodo}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-remata-orange transition-colors hover:bg-remata-peach/60"
          >
            <RotateCcw size={11} />
            Limpiar
          </button>
        )}
      </div>

      {/* Categorías colapsables */}
      <CategoriasFilter categorias={categorias} />

      {/* Estado del producto */}
      <FilterSection titulo="Estado" defaultOpen>
        {CONDICIONES_AGRUPADAS.map((grupo) => (
          <button
            key={grupo.valor}
            onClick={() => toggleFiltro('condicion', grupo.valor)}
            className={`
              w-full rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-all duration-200
              ${condicionActiva === grupo.valor
                ? 'bg-remata-ink text-white shadow-sm'
                : 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink'
              }
            `}
          >
            {grupo.valor === 'nuevo' ? '✨' : '♻️'} {grupo.label}
          </button>
        ))}
      </FilterSection>

      {/* Duración */}
      <FilterSection titulo="Tiempo restante" defaultOpen={false}>
        {DURACIONES.map((d) => (
          <button
            key={d.valor}
            onClick={() => toggleFiltro('duracion', d.valor)}
            className={`
              w-full rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-all duration-200
              ${duracionActiva === d.valor
                ? 'bg-remata-ink text-white shadow-sm'
                : 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink'
              }
            `}
          >
            ⏱️ {d.label}
          </button>
        ))}
      </FilterSection>

      {/* Precio */}
      <FilterSection titulo="Precio actual" defaultOpen={false}>
        {RANGOS_PRECIO.map((rango) => (
          <button
            key={rango.valor}
            onClick={() => toggleFiltro('precio', rango.valor)}
            className={`
              w-full rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-all duration-200
              ${precioActivo === rango.valor
                ? 'bg-remata-ink text-white shadow-sm'
                : 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink'
              }
            `}
          >
            {rango.label}
          </button>
        ))}
      </FilterSection>

      {/* Calificación del vendedor */}
      <FilterSection titulo="Calificación vendedor" defaultOpen={false}>
        {CALIFICACIONES.map((cal) => (
          <button
            key={cal.valor}
            onClick={() => toggleFiltro('calificacion', cal.valor)}
            className={`
              flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-all duration-200
              ${calificacionActiva === cal.valor
                ? 'bg-remata-ink text-white shadow-sm [&_span]:text-white [&_[data-estado=vacia]]:opacity-60'
                : 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink'
              }
            `}
          >
            <Estrellas cantidad={cal.estrellas} />
            <span className="text-xs">o más</span>
          </button>
        ))}
      </FilterSection>
    </aside>
  );
}
