import type { SubastaFeedItem } from '@/lib/subastas/types';
import { SubastaCard } from './subasta-card';

type SubastasGridProps = {
  subastas: SubastaFeedItem[];
};

export function SubastasGrid({ subastas }: SubastasGridProps) {
  if (subastas.length === 0) {
    return <SubastasEmptyState />;
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {subastas.map((subasta) => (
        <SubastaCard key={subasta.id} subasta={subasta} />
      ))}
    </div>
  );
}

function SubastasEmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-remata-stone/20 bg-white/50 px-6 py-16 text-center">
      <span className="text-5xl">🔨</span>
      <div>
        <h3 className="text-lg font-bold text-remata-ink">
          No hay subastas activas
        </h3>
        <p className="mt-1 text-sm text-remata-stone">
          Las subastas aparecen acá cuando los vendedores publican artículos.
          Volvé a revisar en un rato.
        </p>
      </div>
    </div>
  );
}
