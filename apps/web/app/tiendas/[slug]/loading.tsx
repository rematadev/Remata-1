import { Skeleton, SkeletonText, SkeletonTabs, SkeletonCardGrid } from '@/components/ui/skeleton';

export default function TiendaLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        {/* Header tienda */}
        <div className="flex items-center gap-4 rounded-2xl border border-black/[0.06] bg-white p-5 sm:p-6">
          <Skeleton className="h-16 w-16 rounded-full sm:h-20 sm:w-20" />
          <div className="flex-1">
            <SkeletonText className="h-7 w-48" />
            <SkeletonText className="mt-1 h-4 w-24" />
            <SkeletonText className="mt-1 h-3 w-56" />
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-6">
          <SkeletonTabs count={2} />
        </div>

        {/* Grid */}
        <div className="mt-6">
          <SkeletonCardGrid count={4} />
        </div>
      </div>
    </main>
  );
}
