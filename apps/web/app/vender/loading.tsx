import { Skeleton, SkeletonText, SkeletonList } from '@/components/ui/skeleton';

export default function VenderLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Skeleton className="h-14 w-14 rounded-full" />
          <div>
            <SkeletonText className="h-7 w-48" />
            <SkeletonText className="mt-1 h-4 w-28" />
          </div>
        </div>

        {/* Stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-2xl" />
          ))}
        </div>

        {/* Acciones */}
        <Skeleton className="mt-6 h-28 w-full rounded-2xl" />

        {/* Lista reciente */}
        <div className="mt-8">
          <SkeletonText className="h-6 w-40" />
          <div className="mt-3">
            <SkeletonList count={4} />
          </div>
        </div>
      </div>
    </main>
  );
}
