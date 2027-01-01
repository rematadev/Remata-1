'use client';

import { SquareX, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Foto } from '@/components/lives/estudio/foto';
import type { AvisoRemata } from '@/lib/avisos-remata/leer';
import { cuando } from '@/lib/avisos-remata/cuando';
import type { FuenteEstudio, Live, ProductoCatalogo } from '@/lib/lives/estudio/types';
import { AvisoCerrable } from './aviso-cerrable';
import { Motivo } from './motivo';

const REINTENTO_MS = 8000;

/** Vuelve a consultar solo cuando cambian los productos del live: recién ahí Remata pudo sacar uno. */
export function useProductosSacados(fuente: FuenteEstudio, live: Live | null): AvisoRemata[] {
  const [avisos, setAvisos] = useState<AvisoRemata[]>([]);
  const liveId = live && live.estado !== 'finalizado' ? live.id : null;
  const productos = live?.productos.map((p) => p.id).sort().join();

  useEffect(() => {
    if (!liveId || !fuente.avisosRemata) return;
    let vigente = true;
    let reintento: ReturnType<typeof setTimeout>;
    const leer = async () => {
      const todos = await fuente.avisosRemata!().catch(() => null);
      if (!vigente) return;
      if (todos) setAvisos(todos.filter((a) => a.accion === 'producto_sacado' && a.live_id === liveId));
      else reintento = setTimeout(() => void leer(), REINTENTO_MS);
    };
    void leer();
    return () => {
      vigente = false;
      clearTimeout(reintento);
    };
  }, [fuente, liveId, productos]);

  return avisos.filter((a) => a.live_id === liveId);
}

export function ProductosSacados({ avisos, catalogo }: { avisos: AvisoRemata[]; catalogo: ProductoCatalogo[] }) {
  return avisos.map((a) => (
    <AvisoCerrable key={a.id} id={`producto:${a.id}`}>
      <p className="flex items-center gap-2 font-bold">
        <TriangleAlert aria-hidden="true" size={20} />
        Remata sacó un producto
      </p>
      <div className="flex min-w-0 items-center gap-3">
        <Foto src={catalogo.find((p) => p.titulo === a.detalle)?.foto ?? null} />
        <p className="min-w-0 [overflow-wrap:anywhere]">
          <b className="block">{a.detalle ?? 'Un producto'}</b>
          <span className="text-sm">Ya no se ofrece en este live.</span>
        </p>
      </div>
      <Motivo titulo="Motivo" texto={a.motivo} />
    </AvisoCerrable>
  ));
}

export function LiveCortado({ corte, ahora }: { corte: AvisoRemata; ahora: number }) {
  return (
    <>
      <p className="text-sm text-remata-secondary">Estudio de lives</p>
      <SquareX aria-hidden="true" size={32} className="text-remata-accent" />
      <h1>Remata cortó tu live</h1>
      <p role="status">La transmisión terminó {cuando(corte.creado_en, ahora)}.</p>
      <Motivo texto={corte.motivo} />
      <p>Las ventas que ya hiciste siguen en Mis subastas.</p>
    </>
  );
}
