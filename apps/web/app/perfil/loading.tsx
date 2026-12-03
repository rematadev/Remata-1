import { Skeleton, SkeletonText } from '@/components/ui/skeleton';

export default function PerfilLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-2xl">
        <SkeletonText className="h-7 w-32" />

        {/* Avatar + Info */}
        <div className="mt-6 flex items-center gap-4 rounded-2xl border border-black/[0.06] bg-white p-5">
          <Skeleton className="h-16 w-16 rounded-full" />
          <div className="flex-1">
            <SkeletonText className="h-5 w-40" />
            <SkeletonText className="mt-1 h-4 w-28" />
          </div>
        </div>

        {/* Secciones */}
        <Skeleton className="mt-6 h-28 w-full rounded-2xl" />
        <Skeleton className="mt-4 h-32 w-full rounded-2xl" />
        <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
      </div>
    </main>
  );
}
