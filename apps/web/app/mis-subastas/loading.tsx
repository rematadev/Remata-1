import { SkeletonText, SkeletonTabs, SkeletonCardGrid } from '@/components/ui/skeleton';

export default function MisSubastasLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SkeletonText className="h-7 w-40" />
            <SkeletonText className="mt-2 h-4 w-64" />
          </div>
          <SkeletonText className="h-12 w-40 rounded-full" />
        </div>
        <div className="mt-6">
          <SkeletonTabs count={3} />
        </div>
        <div className="mt-6">
          <SkeletonCardGrid count={4} />
        </div>
      </div>
    </main>
  );
}
