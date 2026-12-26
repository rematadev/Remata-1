'use client';

import { useEffect, useSyncExternalStore } from 'react';

// Mientras "¡Es tuyo!" está en pantalla, la recepción no repite la misma compra.
const visibles = new Set<string>();
const oyentes = new Set<() => void>();
const suscribir = (fn: () => void) => (oyentes.add(fn), () => void oyentes.delete(fn));
const cambiar = (accion: () => void) => {
	accion();
	oyentes.forEach((fn) => fn());
};

export function useAnunciarPagada(ordenId: string, visible: boolean) {
	useEffect(() => {
		if (!visible) return;
		cambiar(() => visibles.add(ordenId));
		return () => cambiar(() => visibles.delete(ordenId));
	}, [ordenId, visible]);
}

export function usePagadaEnPantalla(ordenId: string) {
	return useSyncExternalStore(suscribir, () => visibles.has(ordenId), () => false);
}
