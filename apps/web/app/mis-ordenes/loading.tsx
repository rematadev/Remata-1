import { SkeletonText, SkeletonTabs, SkeletonCardGrid } from '@/components/ui/skeleton';

export default function MisOrdenesLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <div>
          <SkeletonText className="h-7 w-36" />
          <SkeletonText className="mt-2 h-4 w-56" />
        </div>
        <div className="mt-6">
          <SkeletonTabs count={2} />
        </div>
        <div className="mt-6">
          <SkeletonCardGrid count={4} />
        </div>
      </div>
    </main>
  );
}
