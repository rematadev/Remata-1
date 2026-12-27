'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { evidenciaDelNavegador, type Cambio } from '@/lib/evidencia/fuente';
import { crearReloj, sincronizarConServidor } from '@/lib/lives/feed/reloj';
import { llamar, type FuncionEntrega, type Respuesta } from './rpc';

const RELECTURA_MS = 30_000;
const TIC_MS = 5_000;

type Opciones<D, P> = {
	/** Estable entre renders. Lanza si no se pudo leer. */
	leer(): Promise<D | null>;
	paso(datos: NoInfer<D>, ahora: number): P;
	/** Pasos que ya no cambian solos. */
	terminados: string[];
	cambios: Cambio[];
};

/** Una orden al día (Realtime, relectura y al volver), con el paso calculado con la hora del servidor. */
export function useAlDia<D, P extends { tipo: string }>({ leer, paso: calcular, terminados, cambios }: Opciones<D, P>) {
	const [datos, setDatos] = useState<D | null>();
	const [fallo, setFallo] = useState(false);
	const [reloj] = useState(() => crearReloj());
	const [ahora, setAhora] = useState<number>();
	const turno = useRef(0);
	const terminada = useRef(false);
	const fijos = useRef({ calcular, terminados, cambios });
	fijos.current = { calcular, terminados, cambios };

	const releer = useCallback(async () => {
		const mio = ++turno.current;
		try {
			const nuevos = await leer();
			// Una lectura vieja no pisa a una más nueva.
			if (mio !== turno.current) return;
			const instante = reloj.ahora();
			terminada.current = nuevos !== null && fijos.current.terminados.includes(fijos.current.calcular(nuevos, instante).tipo);
			setAhora(instante);
			setDatos(nuevos);
			setFallo(false);
		} catch {
			console.error('entrega: no se pudo leer la orden');
			if (mio === turno.current) setFallo(true);
		}
	}, [leer, reloj]);

	useEffect(() => {
		// La hora primero: sin ella el paso saldría con el reloj del celular.
		void sincronizarConServidor(reloj).then(releer);
		const soltar = evidenciaDelNavegador()?.suscribir(fijos.current.cambios, () => void releer());
		const alVolver = () => {
			if (document.visibilityState === 'visible') void sincronizarConServidor(reloj).then(releer);
		};
		const respaldo = setInterval(() => {
			if (!terminada.current && document.visibilityState === 'visible') void releer();
		}, RELECTURA_MS);
		const tic = setInterval(() => setAhora(reloj.ahora()), TIC_MS);
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(respaldo);
			clearInterval(tic);
			document.removeEventListener('visibilitychange', alVolver);
			soltar?.();
		};
	}, [releer, reloj]);

	const paso = datos && ahora !== undefined ? calcular(datos, ahora) : null;
	return { datos, paso, fallo, releer, ahora };
}

export type Enviar = (funcion: FuncionEntrega, args: Record<string, unknown>) => Promise<boolean>;

/** Una acción a la vez; después se relee. */
export function useEnviar(releer: () => Promise<void>) {
	const [ocupado, setOcupado] = useState(false);
	const [rechazo, setRechazo] = useState<Extract<Respuesta, { ok: false }> | null>(null);
	const enCurso = useRef(false);

	const enviar: Enviar = async (funcion, args) => {
		if (enCurso.current) return false;
		enCurso.current = true;
		setOcupado(true);
		setRechazo(null);
		const r = await llamar(funcion, args);
		// Pase lo que pase se vuelve a leer: el paso puede haber cambiado.
		await releer();
		if (!r.ok) setRechazo(r);
		enCurso.current = false;
		setOcupado(false);
		return r.ok;
	};

	return { enviar, ocupado, error: rechazo?.mensaje ?? '' };
}
