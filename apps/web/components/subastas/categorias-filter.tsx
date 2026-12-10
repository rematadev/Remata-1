'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import type { Categoria } from '@/lib/subastas/types';
import { esSubcategoriaDe, getSubcategorias } from '@/lib/categorias/catalogo';
import { FilterSection } from './filter-section';

type CategoriasFilterProps = {
  categorias: Categoria[];
};

const BOTON_BASE = 'w-full rounded-xl text-left font-medium transition-all duration-200';
const BOTON_ACTIVO = 'bg-remata-ink text-white shadow-sm';
const BOTON_INACTIVO = 'text-remata-stone hover:bg-remata-sand hover:text-remata-ink';

export function CategoriasFilter({ categorias }: CategoriasFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const categoriaActiva = searchParams.get('categoria');
  const subcategoriaParam = searchParams.get('subcategoria');
  const subcategoriaActiva =
    categoriaActiva && subcategoriaParam && esSubcategoriaDe(categoriaActiva, subcategoriaParam)
      ? subcategoriaParam
      : null;

  function navegar(params: URLSearchParams) {
    router.push(`/subastas?${params.toString()}` as Route);
  }

  // Cambiar o limpiar la categoría siempre descarta la subcategoría.
  function handleSelect(categoriaId: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('subcategoria');

    if (categoriaId) {
      params.set('categoria', categoriaId);
    } else {
      params.delete('categoria');
    }

    navegar(params);
  }

  function handleSelectSubcategoria(categoriaId: string, subcategoriaId: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('categoria', categoriaId);

    if (subcategoriaActiva === subcategoriaId) {
      params.delete('subcategoria');
    } else {
      params.set('subcategoria', subcategoriaId);
    }

    navegar(params);
  }

  return (
    <FilterSection titulo="Categorías" defaultOpen>
      <button
        type="button"
        aria-pressed={!categoriaActiva}
        onClick={() => handleSelect(null)}
        className={`${BOTON_BASE} px-3 py-1.5 text-sm ${!categoriaActiva ? BOTON_ACTIVO : BOTON_INACTIVO}`}
      >
        🏷️ Todas
      </button>

      {categorias.map((cat) => {
        const activa = categoriaActiva === cat.id;
        const subcategorias = activa ? getSubcategorias(cat.id) : [];

        return (
          <div key={cat.id} className="flex flex-col gap-1">
            <button
              type="button"
              aria-pressed={activa}
              onClick={() => handleSelect(cat.id)}
              className={`${BOTON_BASE} px-3 py-1.5 text-sm ${activa ? BOTON_ACTIVO : BOTON_INACTIVO}`}
            >
              {cat.icono} {cat.nombre}
            </button>

            {subcategorias.length > 0 && (
              <div
                role="group"
                aria-label={`Subcategorías de ${cat.nombre}`}
                className="ml-3 flex flex-col gap-0.5 border-l border-remata-stone/20 pl-2"
              >
                {subcategorias.map((sub) => {
                  const subActiva = subcategoriaActiva === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      aria-pressed={subActiva}
                      onClick={() => handleSelectSubcategoria(cat.id, sub.id)}
                      className={`${BOTON_BASE} px-2.5 py-1 text-[13px] ${subActiva ? BOTON_ACTIVO : BOTON_INACTIVO}`}
                    >
                      {sub.nombre}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </FilterSection>
  );
}
