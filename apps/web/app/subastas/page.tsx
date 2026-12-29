import { Suspense } from "react";
import { getSubastasActivas, getCategorias } from "@/lib/subastas/queries";
import { LivesEncontrados } from "@/components/subastas/lives-encontrados";
import { livesAlAire } from "@/lib/lives/buscar/servidor";
import { FeedHeader } from "@/components/subastas/feed-header";
import { FeedRealtimeRefresher } from "@/components/subastas/feed-realtime-refresher";
import { SearchBar } from "@/components/subastas/search-bar";
import { SubastasSidebar } from "@/components/subastas/subastas-sidebar";
import { SubastasGrid } from "@/components/subastas/subastas-grid";
import { aplicarFiltros } from "@/lib/subastas/filtros";
import type { FiltrosSubasta } from "@/lib/subastas/filtros";

type SubastasPageProps = {
	searchParams: Promise<FiltrosSubasta>;
};

export default async function SubastasPage({
	searchParams,
}: SubastasPageProps) {
	const filtros = await searchParams;
	const q = typeof filtros.q === "string" ? filtros.q.trim() : "";
	const [subastas, categorias, lives] = await Promise.all([
		getSubastasActivas(),
		getCategorias(),
		q ? livesAlAire(q) : [],
	]);

	const subastasFiltradas = aplicarFiltros(subastas, filtros);

	return (
		<main className="container-shell py-6 sm:py-8">
			<FeedRealtimeRefresher />

			{/* Header + Buscador */}
			<div className="flex flex-col gap-4">
				<FeedHeader totalActivas={subastasFiltradas.filter((s) => s.estado === "activa").length} />

				<Suspense fallback={null}>
					<SearchBar />
				</Suspense>
				<LivesEncontrados lives={lives} />
			</div>

			{/* Contenido: Sidebar izquierda + Grid */}
			<div className="mt-5 flex flex-col gap-5 lg:flex-row lg:gap-8">
				{/* Sidebar filtros — mobile: arriba del grid, desktop: izquierda */}
				<div className="w-full lg:w-60 lg:shrink-0">
					<div className="lg:sticky lg:top-6">
						<Suspense fallback={null}>
							<SubastasSidebar categorias={categorias} />
						</Suspense>
					</div>
				</div>

				{/* Grid principal */}
				<div className="min-w-0 flex-1">
					<SubastasGrid subastas={subastasFiltradas} />
				</div>
			</div>
		</main>
	);
}
