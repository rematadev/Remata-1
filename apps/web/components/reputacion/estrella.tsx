export type EstadoEstrella = "llena" | "vacia" | "previa";

const PATH =
	"M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z";

// llena: relleno sólido borgoña. vacía: solo contorno, sin relleno.
// previa (hover): contorno borgoña con relleno translúcido, distinto de la selección.
export function Estrella({
	estado,
	className = "h-5 w-5",
}: {
	estado: EstadoEstrella;
	className?: string;
}) {
	const color = estado === "vacia" ? "text-remata-secondary" : "text-remata-accent";
	return (
		<svg
			viewBox="0 0 24 24"
			aria-hidden="true"
			data-estado={estado}
			fill={estado === "vacia" ? "none" : "currentColor"}
			fillOpacity={estado === "previa" ? 0.3 : 1}
			stroke="currentColor"
			strokeWidth={estado === "llena" ? 0 : 1.5}
			strokeLinejoin="round"
			className={`${className} ${color}`}
		>
			<path d={PATH} />
		</svg>
	);
}
