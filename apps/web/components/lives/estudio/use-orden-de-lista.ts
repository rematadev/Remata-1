'use client';

import { useRef, useState } from 'react';
import type { ProductoLive } from '@/lib/lives/feed/types';
import type { Resultado } from '@/lib/lives/estudio/types';

type Cambio = { liveId: string; ids: string[]; anuncio: string };

export function useOrdenDeLista(liveId: string | undefined, productos: ProductoLive[], guardar: (id: string, ids: string[]) => Promise<Resultado>,
  avisar: (mensaje: string) => void, fallar: (error: string) => void) {
  const pendiente = useRef<Cambio | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<Cambio | null>(null);
  const porId = new Map(productos.map((p) => [p.id, p]));
  const aplicable = (c: Cambio | null): c is Cambio => Boolean(c && c.liveId === liveId && c.ids.length === porId.size && c.ids.every((id) => porId.has(id)));

  async function mover(producto: ProductoLive, paso: -1 | 1) {
    if (!liveId) return;
    const anterior = pendiente.current;
    if (anterior && !aplicable(anterior)) return;
    const ids = anterior ? [...anterior.ids] : productos.map((p) => p.id);
    const desde = ids.indexOf(producto.id);
    const destino = desde + paso;
    if (desde < 0 || destino < 0 || destino >= ids.length) return;
    [ids[desde], ids[destino]] = [ids[destino], ids[desde]];
    let actual: Cambio = { liveId, ids, anuncio: `${producto.titulo}, posición ${destino + 1} de ${ids.length}.` };
    pendiente.current = actual;
    setVistaPrevia(actual);
    if (anterior) return;

    fallar('');
    avisar('Guardando el orden…');
    // Un solo envío a la vez. El último pedido ya incluye todos los movimientos intermedios.
    for (;;) {
      const salida = await guardar(actual.liveId, actual.ids);
      if (!salida.ok) {
        fallar(salida.error);
        avisar('');
        break;
      }
      const siguiente = pendiente.current;
      if (!siguiente || siguiente === actual) {
        avisar(actual.anuncio);
        break;
      }
      actual = siguiente;
    }
    pendiente.current = null;
    setVistaPrevia(null);
  }

  return { mover, actualizando: vistaPrevia !== null, productos: aplicable(vistaPrevia) ? vistaPrevia.ids.map((id) => porId.get(id)!) : productos };
}
