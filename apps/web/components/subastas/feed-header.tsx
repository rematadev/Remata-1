type FeedHeaderProps = {
  totalActivas: number;
};

export function FeedHeader({ totalActivas }: FeedHeaderProps) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <div className="section-tag mb-2">Santa Cruz de la Sierra</div>
        <h1 className="text-3xl font-bold text-remata-ink sm:text-4xl">
          Subastas
        </h1>
        <p className="mt-1 text-sm text-remata-stone">
          {totalActivas > 0
            ? `${totalActivas} ${totalActivas === 1 ? 'subasta activa' : 'subastas activas'} ahora mismo`
            : 'Subastas en tiempo real en Santa Cruz'
          }
        </p>
      </div>

      {/* Live pill */}
      <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-remata-orange/10 px-3 py-1.5 text-xs font-medium text-remata-orange border border-remata-orange/20">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-remata-orange opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-remata-orange" />
        </span>
        En vivo
      </div>
    </div>
  );
}
