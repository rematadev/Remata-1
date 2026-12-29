import type { Live } from '@/lib/lives/feed/types';
import { palabrasBusqueda } from '@/lib/lives/tags';
import type { MotivoLive, ResultadoLive } from './types';

const MOTIVOS: MotivoLive[] = ['tag', 'titulo', 'producto'];

/** La misma agrupación que buscar_lives, sobre los lives de muestra. */
export function buscarEnLives(lives: Live[], texto: string): ResultadoLive[] {
  const buscadas = palabrasBusqueda(texto);
  if (!buscadas.length) return [];
  const encontrados = lives.filter((l) => l.estado === 'en_vivo').flatMap((live) => {
    const fuentes = [
      live.tags ?? [],
      [live.titulo],
      live.productos.filter((p) => p.estado !== 'vendido').map((p) => p.titulo),
    ];
    const palabras = new Set<string>();
    const grupo = fuentes.findIndex((textos) => {
      textos.flatMap(palabrasBusqueda).forEach((p) => palabras.add(p));
      return buscadas.every((p) => palabras.has(p));
    });
    return grupo < 0 ? [] : [{ grupo, live }];
  });
  return encontrados
    .sort((a, b) => a.grupo - b.grupo)
    .slice(0, 50)
    .map(({ grupo, live }) => ({
      id: live.id, titulo: live.titulo, vendedorNombre: live.vendedorNombre, tags: live.tags ?? [], motivo: MOTIVOS[grupo]!,
    }));
}
