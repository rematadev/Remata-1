import { getArchivados } from "@/lib/publicar/archivados";
import { RecuperarBoton } from "./recuperar-boton";

export async function Archivados({ userId }: { userId: string }) {
	const archivados = await getArchivados(userId);
	if (archivados?.length === 0) return null;

	return (
		<section aria-labelledby="archivados-titulo" className="mt-6">
			<h2 id="archivados-titulo" className="text-sm font-bold text-remata-ink">
				Archivados
			</h2>
			{archivados === null ? (
				<p role="alert" className="feedback-error mt-2">
					No pudimos cargar tus productos archivados. Recargá la página.
				</p>
			) : (
				<>
					<p className="mt-1 text-xs text-remata-stone">
						Pasaron 7 días sin actividad. Si recuperás uno, vuelve a Sin publicar.
					</p>
					<ul className="mt-2 flex flex-col gap-2">
						{archivados.map((producto) => (
							<li
								key={producto.id}
								className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-remata-line bg-white p-3"
							>
								<p className="min-w-0 flex-1 basis-32 text-sm font-medium text-remata-ink [overflow-wrap:anywhere]">
									{producto.titulo}
								</p>
								<RecuperarBoton productoId={producto.id} titulo={producto.titulo} />
							</li>
						))}
					</ul>
				</>
			)}
		</section>
	);
}
