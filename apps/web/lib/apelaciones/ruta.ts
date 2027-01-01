import type { Route } from 'next';

export function rutaApelaciones(respondidas: boolean, id?: string) {
  const p = new URLSearchParams({ ...(respondidas && { ver: 'respondidas' }), ...(id && { id }) });
  return `/admin/apelaciones${p.size ? `?${p}` : ''}` as Route;
}
