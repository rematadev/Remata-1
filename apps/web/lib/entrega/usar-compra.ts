'use client';

import { useCallback } from 'react';
import { leerEntregaCompra } from './leer-comprador';
import { pasoComprador } from './paso-comprador';
import { useAlDia } from './usar-al-dia';

const TERMINADOS = ['recibido', 'resuelto', 'cerrada'];

export function useCompra(ordenId: string, usuarioId: string) {
	const leer = useCallback(() => leerEntregaCompra(ordenId), [ordenId]);
	const { datos, ...resto } = useAlDia({
		leer,
		paso: pasoComprador,
		terminados: TERMINADOS,
		cambios: [
			...['envios', 'entregas', 'reclamos', 'reclamo_agregados', 'resoluciones'].map((tabla) => ({ tabla, filtro: `orden_id=eq.${ordenId}` })),
			{ tabla: 'ordenes', filtro: `id=eq.${ordenId}` },
			{ tabla: 'pagos', filtro: `comprador_id=eq.${usuarioId}` },
		],
	});
	return { datos, ...resto };
}
