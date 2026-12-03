import { Skeleton, SkeletonText, SkeletonCardGrid } from '@/components/ui/skeleton';

export default function SubastasLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      {/* Header + SearchBar */}
      <div className="flex flex-col gap-4">
        <div>
          <SkeletonText className="h-7 w-56" />
          <SkeletonText className="mt-2 h-4 w-40" />
        </div>
        <Skeleton className="h-12 w-full rounded-2xl" />
      </div>

      {/* Sidebar + Grid */}
      <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:gap-8">
        <div className="w-full lg:w-60 lg:shrink-0">
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
        <div className="min-w-0 flex-1">
          <SkeletonCardGrid count={8} />
        </div>
      </div>
    </main>
  );
}
