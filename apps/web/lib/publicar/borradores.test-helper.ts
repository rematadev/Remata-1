type Fila = Record<string, unknown>;
export type Tablas = Record<string, Fila[]>;

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

export const ID = {
	libre: id(1), enLive: id(2), subastado: id(3), vendido: id(4),
	reservado: id(5), archivado: id(6), ajeno: id(7),
};

function producto(productoId: string, extra: Fila = {}): Fila {
	return {
		id: productoId, vendedor_id: "user-1", titulo: "Florero rápido", descripcion: "",
		categoria_id: "otros", subcategoria_id: "otros-otros", condicion: "buen_estado",
		precio_base: "80.00", moneda: "BOB", estado: "borrador",
		fotos: ["https://picsum.photos/florero.jpg"], ...extra,
	};
}

export function datos(): Tablas {
	return {
		productos: [
			producto(ID.libre),
			producto(ID.enLive, { fotos: [] }),
			producto(ID.subastado),
			producto(ID.vendido, { estado: "vendido" }),
			producto(ID.reservado, { estado: "reservado" }),
			producto(ID.archivado, { estado: "archivado" }),
			producto(ID.ajeno, { vendedor_id: "user-2" }),
		],
		subastas: [{ producto_id: ID.subastado }],
		lives: [
			{ id: "live-abierto", vendedor_id: "user-1", estado: "preparando" },
			{ id: "live-viejo", vendedor_id: "user-1", estado: "finalizado" },
		],
		live_productos: [
			{ live_id: "live-abierto", producto_id: ID.enLive },
			{ live_id: "live-viejo", producto_id: ID.libre },
		],
	};
}

/** Aplica eq/in sobre las filas, así las consultas se prueban por su resultado. */
export function clienteFalso(tablas: Tablas, falla?: string) {
	return {
		from(tabla: string) {
			let filas = tablas[tabla] ?? [];
			const respuesta = () =>
				falla === tabla ? { data: null, error: { code: "XX000" } } : { data: filas, error: null };
			const consulta = {
				select: () => consulta,
				order: () => consulta,
				eq(columna: string, valor: unknown) {
					filas = filas.filter((fila) => fila[columna] === valor);
					return consulta;
				},
				in(columna: string, valores: unknown[]) {
					filas = filas.filter((fila) => valores.includes(fila[columna]));
					return consulta;
				},
				maybeSingle() {
					const r = respuesta();
					return Promise.resolve({ ...r, data: r.data?.[0] ?? null });
				},
				then(resolver: (valor: unknown) => unknown, rechazar?: (razon: unknown) => unknown) {
					return Promise.resolve(respuesta()).then(resolver, rechazar);
				},
			};
			return consulta;
		},
	};
}
