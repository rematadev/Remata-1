import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import { fechaBolivia } from "@/lib/fechas";
import { getBorradores } from "@/lib/publicar/borradores";
import { formatPrecio } from "@/lib/subastas/format";

export async function SinPublicar({ userId }: { userId: string }) {
	const resultado = await getBorradores(userId);
	if (resultado.tipo === "ok" && resultado.borradores.length === 0) return null;

	return (
		<section aria-labelledby="sin-publicar-titulo" className="mt-6">
			<h2 id="sin-publicar-titulo" className="text-sm font-bold text-remata-ink">
				Sin publicar
			</h2>
			{resultado.tipo === "error" ? (
				<p role="alert" className="feedback-error mt-2">
					No pudimos cargar tus productos sin publicar. Recargá la página.
				</p>
			) : (
				<>
					<p className="mt-1 text-xs text-remata-stone">
						Todavía no tienen subasta. También podés sumarlos a tu próximo live.
					</p>
					<ul className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
						{resultado.borradores.map((borrador) => (
							<li
								key={borrador.id}
								className="flex min-w-0 gap-3 rounded-2xl border border-remata-line bg-white p-3"
							>
								<div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-remata-sand">
									{borrador.fotos[0] ? (
										<Image src={borrador.fotos[0]} alt={borrador.titulo} fill sizes="80px" className="object-cover" />
									) : (
										<span aria-hidden="true" className="flex h-full items-center justify-center text-2xl">📦</span>
									)}
								</div>
								<div className="min-w-0 flex-1">
									<p className="line-clamp-2 text-sm font-medium text-remata-ink [overflow-wrap:anywhere]">
										{borrador.titulo}
									</p>
									<p className="price-display text-sm text-remata-ink">
										{formatPrecio(borrador.precioBase, borrador.moneda)}
									</p>
									{borrador.enLive ? (
										<p className="mt-1 text-xs text-remata-stone">
											Está en un live. Podés subastarlo cuando termine.
										</p>
									) : (
										<>
											<p className="text-xs text-remata-stone">Todavía sin subastar</p>
											{borrador.seArchivaEn && (
												<p className="mt-1 text-xs font-semibold text-red-700">
													Se archiva el{" "}
													{fechaBolivia(borrador.seArchivaEn, { weekday: "long", day: "numeric", month: "long" })}.
													Subastalo o sumalo a un live para que no se archive.
												</p>
											)}
											<Link
												href={`/publicar?producto=${borrador.id}` as Route}
												aria-label={`Subastar ${borrador.titulo}`}
												className="button-primary mt-2 w-full text-sm"
											>
												Subastar
											</Link>
										</>
									)}
								</div>
							</li>
						))}
					</ul>
				</>
			)}
		</section>
	);
}
