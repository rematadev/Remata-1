import { Skeleton, SkeletonText } from '@/components/ui/skeleton';

export default function SubastaDetalleLoading() {
  return (
    <main className="container-shell py-6 sm:py-8">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
          {/* Foto */}
          <Skeleton className="aspect-square w-full rounded-2xl lg:w-96" />

          {/* Info */}
          <div className="flex flex-1 flex-col gap-4">
            <SkeletonText className="h-7 w-4/5" />
            <SkeletonText className="h-4 w-1/3" />
            <Skeleton className="mt-2 h-20 w-full rounded-2xl" />
            <Skeleton className="h-12 w-full rounded-full" />
            <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    </main>
  );
}
