'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { prepararFoto } from '@/lib/cobros/imagen';
import type { Fallo, FuenteEvidencia } from '@/lib/evidencia/fuente';

// La base no acepta fotos de más de 12 h: se vuelven a subir un rato antes.
const VALE_MS = 11 * 60 * 60_000;
// Sin jpg: ya estaba guardada; url es también lo que se manda.
type Foto = { id: number; jpg?: Blob; url: string; subida?: { ruta: string; cuando: number } };
type Opciones = { iniciales?: readonly string[]; preparar?: (archivo: File) => Promise<Blob | null> };
const liberar = (f: Foto) => { if (f.jpg) URL.revokeObjectURL(f.url); };
const visibles = (lista: Foto[]) => lista.map(({ id, url }) => ({ id, url }));

/**
 * Fotos elegidas y todavía sin mandar. Se suben recién al enviar, y un reintento reutiliza
 * las que ya subieron: con las mismas rutas la base reconoce el pedido repetido.
 */
export function useFotos(maximo: number, { iniciales = [], preparar = prepararFoto }: Opciones = {}) {
	const [guardadas] = useState<Foto[]>(() => iniciales.map((url, id) => ({ id, url, subida: { ruta: url, cuando: Infinity } })));
	const lista = useRef<Foto[]>(guardadas);
	const proximo = useRef(guardadas.length);
	const vivo = useRef(true);
	const [fotos, setFotos] = useState<readonly Pick<Foto, 'id' | 'url'>[]>(() => visibles(guardadas));
	const [preparando, setPreparando] = useState(0);
	const [aviso, setAviso] = useState('');

	const publicar = useCallback((nueva: Foto[]) => {
		lista.current = nueva;
		if (vivo.current) setFotos(visibles(nueva));
	}, []);
	const vaciar = useCallback(() => {
		lista.current.forEach(liberar);
		publicar([]);
		setAviso('');
	}, [publicar]);
	useEffect(() => {
		vivo.current = true;
		return () => {
			vivo.current = false;
			lista.current.forEach(liberar);
			lista.current = lista.current.filter((f) => !f.jpg);
		};
	}, []);

	async function agregar(archivos: File[]) {
		setAviso('');
		setPreparando((n) => n + 1);
		// De a una: varias fotos grandes a la vez agotan la memoria de un celular.
		for (const archivo of archivos) {
			const jpg = await preparar(archivo).catch(() => null);
			if (!vivo.current) return;
			if (!jpg) { setAviso('No pudimos usar esa foto. Probá con otra.'); continue; }
			const nueva = { id: proximo.current++, jpg, url: URL.createObjectURL(jpg) };
			// Con lugar para una sola, la nueva reemplaza a la anterior.
			if (maximo === 1) lista.current.splice(0).forEach(liberar);
			if (lista.current.length >= maximo) {
				URL.revokeObjectURL(nueva.url);
				setAviso(`Podés mandar hasta ${maximo} fotos.`);
				break;
			}
			publicar([...lista.current, nueva]);
		}
		setPreparando((n) => n - 1);
	}

	function quitar(id: number) {
		const foto = lista.current.find((f) => f.id === id);
		if (foto) liberar(foto);
		setAviso('');
		publicar(lista.current.filter((f) => f.id !== id));
	}

	function hacerPortada(id: number) {
		publicar([...lista.current].sort((a, b) => Number(b.id === id) - Number(a.id === id)));
	}

	async function subir(fuente: Pick<FuenteEvidencia, 'subir'>, usuarioId: string, ordenId: string, alAvanzar?: (texto: string) => void): Promise<{ ok: true; rutas: string[] } | Fallo> {
		const elegidas = lista.current;
		const rutas: string[] = [];
		for (const [i, foto] of elegidas.entries()) {
			if (!foto.subida || Date.now() - foto.subida.cuando > VALE_MS) {
				alAvanzar?.(elegidas.length > 1 ? `Subiendo la foto ${i + 1} de ${elegidas.length}…` : 'Subiendo la foto…');
				const r = await fuente.subir(usuarioId, ordenId, foto.jpg!);
				if (!r.ok) return r;
				foto.subida = { ruta: r.ruta, cuando: Date.now() };
			}
			rutas.push(foto.subida.ruta);
		}
		return { ok: true, rutas };
	}
	/** Después de `FOTO_INVALIDA`: las rutas ya no sirven y hay que subirlas de nuevo. */
	const olvidarSubidas = () => lista.current.forEach((f) => { if (f.jpg) f.subida = undefined; });

	return { fotos, maximo, preparando: preparando > 0, aviso, agregar, quitar, hacerPortada, subir, olvidarSubidas, vaciar };
}
export type Fotos = ReturnType<typeof useFotos>;
