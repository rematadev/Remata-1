/**
 * Skeleton primitivos para loading states.
 * Usados en loading.tsx de cada ruta con data fetching.
 */

type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse rounded-xl bg-remata-sand/60 ${className}`}
      aria-hidden="true"
    />
  );
}

export function SkeletonText({ className = '' }: SkeletonProps) {
  return (
    <div
      className={`h-4 animate-pulse rounded-md bg-remata-sand/60 ${className}`}
      aria-hidden="true"
    />
  );
}

/** Grid de cards skeleton para feeds de subastas */
export function SkeletonCardGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="auction-card flex flex-col"
        >
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-3.5">
            <SkeletonText className="w-4/5" />
            <SkeletonText className="h-3 w-1/3" />
            <div className="mt-auto pt-2">
              <SkeletonText className="h-6 w-2/5" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Tabs skeleton */
export function SkeletonTabs({ count = 3 }: { count?: number }) {
  return (
    <div className="flex gap-1 rounded-2xl border border-remata-stone/10 bg-remata-sand/30 p-1">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-9 flex-1 rounded-xl" />
      ))}
    </div>
  );
}

/** Lista de rows skeleton */
export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-4 rounded-2xl border border-remata-stone/10 bg-white p-4"
        >
          <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="flex flex-1 flex-col gap-1.5">
            <SkeletonText className="w-3/5" />
            <SkeletonText className="h-3 w-2/5" />
          </div>
          <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}
