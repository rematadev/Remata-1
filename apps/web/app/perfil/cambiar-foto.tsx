"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { mensajeBloqueo, textoBloqueo } from "@/lib/auth/datos-cuenta-errores";
import { BUCKET_PERFIL } from "@/lib/auth/foto-perfil";
import { uuid } from "@/lib/lives/carga-rapida/foto";
import { prepararPerfil } from "@/lib/lives/carga-rapida/imagen";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

const TOPE = "Llegaste al límite de 20 fotos en 24 horas.";
const FALLO = "No pudimos guardar la foto. Intentá de nuevo.";
const boton =
	"inline-flex min-h-11 items-center gap-1.5 rounded-full border border-remata-control-outline px-4 text-sm font-semibold text-remata-ink transition-colors hover:border-remata-orange hover:text-remata-orange disabled:opacity-60";

/** Elegir, cambiar o quitar la foto de perfil. */
export function CambiarFoto({ usuarioId, actual, bloqueadaHasta }: {
	usuarioId: string; actual: string | null; bloqueadaHasta?: string;
}) {
	const router = useRouter();
	const entrada = useRef<HTMLInputElement>(null);
	const [enviando, setEnviando] = useState(false);
	const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null);

	/** Devuelve el error, o null si quedó guardado. */
	async function guardar(archivo: File | null): Promise<string | null> {
		const cliente = createBrowserSupabaseClient();
		if (!cliente) return "La foto de perfil no está disponible en este entorno.";
		const fotos = cliente.storage.from(BUCKET_PERFIL);
		let ruta: string | null = null;
		if (archivo) {
			const lista = await prepararPerfil(archivo);
			if (!lista.ok) return lista.error;
			ruta = `${uuid()}.jpg`;
			const { error } = await fotos.upload(ruta, lista.foto, { contentType: "image/jpeg" });
			if (error) return error.message.includes(TOPE) ? TOPE : FALLO;
		}
		const { data, error } = await cliente
			.schema("public")
			.from("usuarios")
			.update({ foto_perfil: ruta })
			.eq("id", usuarioId)
			.select("id");
		const guardada = !error && data?.length === 1;
		// La que ya no se usa no queda publicada.
		const sobra = guardada ? actual : ruta;
		if (sobra) {
			const borrado = await fotos.remove([sobra]);
			if (borrado.error) console.error("perfil: no se pudo borrar la foto anterior");
		}
		return guardada ? null : (error && mensajeBloqueo(error)) || FALLO;
	}

	async function enviar(archivo: File | null) {
		if (enviando) return;
		setEnviando(true);
		setMensaje(null);
		const error = await guardar(archivo).catch(() => FALLO);
		setEnviando(false);
		setMensaje({ texto: error ?? (archivo ? "Tu foto quedó guardada." : "Quitamos tu foto."), error: error !== null });
		if (!error) router.refresh();
	}

	return (
		<div className="mt-3">
			<input
				ref={entrada}
				type="file"
				accept="image/*"
				className="hidden"
				aria-label="Elegir foto de perfil"
				onChange={(e) => {
					const archivo = e.target.files?.[0];
					e.target.value = "";
					if (archivo) void enviar(archivo);
				}}
			/>
			<div className="flex flex-wrap gap-2">
				<button type="button" className={boton} disabled={enviando || !!bloqueadaHasta}
					aria-describedby={bloqueadaHasta ? "foto-bloqueada" : undefined} onClick={() => entrada.current?.click()}>
					<Camera size={16} aria-hidden="true" />
					{enviando ? "Guardando…" : actual ? "Cambiar foto" : "Agregar foto"}
				</button>
				{actual && (
					<button type="button" className={boton} disabled={enviando} onClick={() => void enviar(null)}>
						Quitar foto
					</button>
				)}
			</div>
			{bloqueadaHasta && (
				<p id="foto-bloqueada" className="mt-2 text-sm font-semibold text-remata-ink">{textoBloqueo("FOTO_BLOQUEADA", bloqueadaHasta)}</p>
			)}
			<p className="mt-2 text-xs text-remata-stone">Se ve en tu cuenta y en los lives. Cualquiera puede verla.</p>
			<p role={mensaje?.error ? "alert" : "status"} className="mt-1 text-sm font-medium text-remata-ink">
				{mensaje?.texto}
			</p>
		</div>
	);
}
