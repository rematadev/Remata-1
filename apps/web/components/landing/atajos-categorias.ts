import type { Route } from 'next';
import type { CategoriaCatalogo, CategoriaId } from '@/lib/categorias/catalogo';

type SubcategoriaIdDe<C extends CategoriaId> = Extract<CategoriaCatalogo, { id: C }>['subcategorias'][number]['id'];

/**
 * Link al feed filtrado. Los tipos solo aceptan ids del catálogo y una
 * subcategoría que pertenezca a la categoría indicada.
 */
export function hrefFeedCategoria<C extends CategoriaId>(categoria: C, subcategoria?: SubcategoriaIdDe<C>): Route {
  const params = new URLSearchParams({ categoria });
  if (subcategoria) params.set('subcategoria', subcategoria);
  return `/subastas?${params.toString()}` as Route;
}
