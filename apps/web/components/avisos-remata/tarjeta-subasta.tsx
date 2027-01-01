import { CirclePause, Eye, EyeOff, SquareX } from 'lucide-react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { Motivo } from './motivo';

const ESTADOS = {
  oculta: { icono: EyeOff, etiqueta: 'Oculta', titulo: 'Remata ocultó tu subasta', clase: 'bg-remata-surface-muted text-remata-ink' },
  frenada: { icono: CirclePause, etiqueta: 'Frenada', titulo: 'Remata restauró tu subasta', clase: 'border border-remata-accent text-remata-accent' },
  restaurada: { icono: Eye, etiqueta: 'Restaurada', titulo: 'Remata restauró tu subasta', clase: 'bg-remata-surface-ice text-remata-ink' },
  cancelada: { icono: SquareX, etiqueta: 'Cancelada', titulo: 'Remata canceló tu subasta', clase: 'bg-remata-accent text-white' },
};

type Props = {
  estado: keyof typeof ESTADOS;
  titulo: string;
  foto?: string;
  motivo: string;
  children?: ReactNode;
};

export function TarjetaSubasta({ estado, titulo, foto, motivo, children }: Props) {
  const { icono: Icono, etiqueta, titulo: encabezado, clase } = ESTADOS[estado];
  return (
    <article className="grid min-w-0 content-start gap-3 rounded-2xl border border-remata-line bg-white p-4 text-remata-ink">
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-remata-surface-muted">
          {foto && <Image src={foto} alt="" fill sizes="56px" className="object-cover" />}
        </div>
        <div className="min-w-0">
          <h3 className="font-bold [overflow-wrap:anywhere]">{titulo}</h3>
          <p className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${clase}`}>
            <Icono aria-hidden="true" size={14} />
            {etiqueta}
          </p>
        </div>
      </div>
      <p className="font-bold">{encabezado}</p>
      <Motivo texto={motivo} />
      {children}
    </article>
  );
}
