'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import type { Categoria } from '@/lib/subastas/types';
import { FilterSection } from './filter-section';

type CategoriasFilterProps = {
  categorias: Categoria[];
};

export function CategoriasFilter({ categorias }: CategoriasFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const categoriaActiva = searchParams.get('categoria');

  function handleSelect(categoriaId: string | null) {
    const params = new URLSearchParams(searchParams.toString());

    if (categoriaId) {
      params.set('categoria', categoriaId);
    } else {
      params.delete('categoria');
    }

    router.push(`/subastas?${params.toString()}` as Route);
  }

  return (
    <FilterSection titulo="Categorías" defaultOpen>
      <button
        onClick={() => handleSelect(null)}
        className={`
          w-full rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-all duration-200
          ${!categoriaActiva
            ? 'bg-remata-ink text-white shadow-sm'
            : 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink'
          }
        `}
      >
        🏷️ Todas
      </button>

      {categorias.map((cat) => (
        <button
          key={cat.id}
          onClick={() => handleSelect(cat.id)}
          className={`
            w-full rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-all duration-200
            ${categoriaActiva === cat.id
              ? 'bg-remata-ink text-white shadow-sm'
              : 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink'
            }
          `}
        >
          {cat.icono} {cat.nombre}
        </button>
      ))}
    </FilterSection>
  );
}
