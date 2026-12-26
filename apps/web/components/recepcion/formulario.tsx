'use client';

import { useRef, useState, type FormEvent } from 'react';
import { principal, titulo as claseTitulo } from '@/components/cobros/comun';
import { SelectorFotos } from '@/components/evidencia/selector-fotos';
import { useFotos } from '@/components/evidencia/use-fotos';
import { evidenciaDelNavegador, type Fallo } from '@/lib/evidencia/fuente';

const MOTIVOS = [
	['no_llego', 'No me llegó'],
	['roto', 'Llegó roto o no funciona'],
	['no_es_lo_que_compre', 'No es lo que compré'],
	['falta_algo', 'Le falta algo'],
] as const;

type Props = {
	ordenId: string;
	usuarioId: string;
	vendedor: string;
	/** Reclamo nuevo, o información para uno abierto. */
	tipo: 'reclamo' | 'agregar';
	/** Antes de la entrega solo se puede avisar que no llegó. */
	entregado: boolean;
	alEnviar(): void | Promise<void>;
};

export function Formulario({ ordenId, usuarioId, vendedor, tipo, entregado, alEnviar }: Props) {
	const reclamo = tipo === 'reclamo';
	const fotos = useFotos(5);
	const [motivo, setMotivo] = useState('');
	const [texto, setTexto] = useState('');
	const [faltas, setFaltas] = useState({ motivo: false, texto: false, fotos: false });
	const [fallo, setFallo] = useState<Fallo | null>(null);
	const [paso, setPaso] = useState('');
	const enviando = useRef(false);
	const sinFotos = motivo === 'no_llego';

	async function enviar(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (enviando.current || fotos.preparando) return;
		const nuevas = { motivo: reclamo && !motivo, texto: !texto.trim(), fotos: reclamo && !sinFotos && !fotos.fotos.length };
		setFaltas(nuevas);
		const foco = nuevas.motivo ? 'motivo-no_llego' : nuevas.texto ? 'texto-reclamo' : nuevas.fotos ? 'fotos-reclamo' : null;
		if (foco) return document.getElementById(foco)?.focus();

		const fuente = evidenciaDelNavegador();
		if (!fuente) return;
		enviando.current = true;
		setFallo(null);
		setPaso('Enviando…');
		const subidas = sinFotos ? { ok: true as const, rutas: [] } : await fotos.subir(fuente, usuarioId, ordenId, setPaso);
		let resultado: { ok: true } | Fallo = subidas.ok ? { ok: true } : subidas;
		if (subidas.ok) {
			setPaso('Enviando…');
			const args = { p_orden_id: ordenId, p_texto: texto.trim(), p_fotos: subidas.rutas };
			resultado = await fuente.accion(
				reclamo ? 'abrir_reclamo' : 'agregar_info_reclamo',
				reclamo ? { ...args, p_motivo: motivo } : args,
			);
		}
		if (resultado.ok) await alEnviar();
		else {
			if (resultado.codigo === 'FOTO_INVALIDA') fotos.olvidarSubidas();
			setFallo(resultado);
		}
		setPaso('');
		enviando.current = false;
	}

	const falta = (mostrar: boolean, mensaje: string) =>
		mostrar && <p role="alert" className="text-sm font-semibold text-remata-red-live">{mensaje}</p>;

	return (
		<form onSubmit={enviar} noValidate className="flex flex-col gap-4">
			<div className="flex flex-col gap-1">
				<h2 tabIndex={-1} className={claseTitulo}>{reclamo ? '¿Qué pasó?' : 'Agregar información'}</h2>
				{reclamo && <p className="text-sm text-remata-secondary">Al enviarlo, el pago a {vendedor} queda frenado.</p>}
			</div>

			{reclamo && (
				<fieldset disabled={Boolean(paso)} className="min-w-0">
					<legend className="sr-only">Motivo</legend>
					{MOTIVOS.filter(([valor]) => entregado || valor === 'no_llego').map(([valor, etiqueta]) => (
						<label key={valor} className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-remata-line py-2">
							<input id={`motivo-${valor}`} type="radio" name="motivo" value={valor} checked={motivo === valor}
								onChange={() => { setMotivo(valor); setFaltas((f) => ({ ...f, motivo: false })); }}
								className="h-5 w-5 shrink-0 accent-remata-accent" />
							{etiqueta}
						</label>
					))}
				</fieldset>
			)}
			{falta(faltas.motivo, 'Elegí qué pasó.')}

			<label className="flex flex-col gap-1.5 font-bold text-remata-ink">
				{reclamo ? 'Contanos más' : '¿Qué querés agregar?'}
				<textarea id="texto-reclamo" value={texto} maxLength={1000} disabled={Boolean(paso)}
					onChange={(e) => setTexto(e.target.value)}
					placeholder={reclamo ? 'Por ejemplo: la pantalla llegó rajada de un lado' : undefined}
					className="min-h-24 w-full min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2 font-normal" />
			</label>
			{falta(faltas.texto, reclamo ? 'Contanos qué pasó, aunque sea en una frase.' : 'Escribí qué querés agregar.')}

			{!sinFotos && (
				<div className="flex flex-col gap-2">
					<h3 className="font-bold text-remata-ink">{reclamo ? 'Fotos del problema' : 'Fotos (si tenés)'}</h3>
					{reclamo && <p className="text-sm text-remata-secondary">Hasta 5, que se vea bien el problema</p>}
					<SelectorFotos fotos={fotos} id="fotos-reclamo" etiqueta="Foto del problema" bloqueado={Boolean(paso)} />
					{falta(faltas.fotos && !fotos.fotos.length, 'Agregá al menos una foto.')}
				</div>
			)}

			{reclamo && <p className="text-sm text-remata-secondary">Arrepentirse de la compra no es un motivo de reclamo.</p>}
			<p className="text-sm font-medium empty:hidden" aria-live="polite">{paso}</p>
			{fallo && <p role="alert" className="text-sm font-semibold text-remata-red-live">{fallo.error}</p>}
			<button type="submit" disabled={Boolean(paso) || fotos.preparando} className={principal}>
				{reclamo ? 'Enviar reclamo' : 'Enviar información'}
			</button>
		</form>
	);
}
