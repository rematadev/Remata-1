'use client';

import { useCallback } from 'react';
import { leerVenta } from './leer-vendedor';
import { pasoVendedor } from './paso-vendedor';
import { useAlDia } from './usar-al-dia';

const TERMINADOS = ['liberado', 'devuelto', 'cancelada', 'cerrada'];

export function useVenta(ordenId: string) {
	const leer = useCallback(() => leerVenta(ordenId), [ordenId]);
	const { datos: venta, ...resto } = useAlDia({
		leer,
		paso: pasoVendedor,
		terminados: TERMINADOS,
		cambios: [
			...['entregas', 'reclamos', 'cobros'].map((tabla) => ({ tabla, filtro: `orden_id=eq.${ordenId}` })),
			{ tabla: 'ordenes', filtro: `id=eq.${ordenId}` },
		],
	});
	return { venta, ...resto };
}
