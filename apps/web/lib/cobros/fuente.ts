import { uuid } from '@/lib/lives/carga-rapida/foto';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type EstadoQr = 'faltan_fotos' | 'en_revision' | 'aprobado' | 'rechazado' | 'cancelado' | 'dado_de_baja';
export type QrResumen = {
	qr_id: string;
	estado: EstadoQr;
	imagen_path: string;
	vence_en: string;
	vencido: boolean;
	por_vencer: boolean;
	de_otra_persona: boolean;
	titular_nombre: string | null;
	motivo: string | null;
	enviado_en: string | null;
	revision_vence_en: string | null;
	rige_desde: string | null;
	fotos_borradas: boolean | null;
};
export type MiQr = { vigente: QrResumen | null; nuevo: QrResumen | null; espera: string | null; esperando: number; retenido: number };
export type Fallo = { ok: false; codigo: string | null; error: string };
type Hecho = { ok: true } | Fallo;
export type Bucket = 'qr-cobro' | 'revision-qr';

type Filtro = { event: '*'; schema: 'public'; table: string; filter: string };
type Canal = { on(tipo: 'postgres_changes', filtro: Filtro, fn: () => void): Canal; subscribe(fn: (estado: string) => void): unknown };
/** Lo que se usa del cliente: estas funciones todavía no están en los tipos generados. */
export type ClienteCobros = {
	rpc(funcion: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
	storage: {
		from(bucket: Bucket): {
			upload(ruta: string, archivo: Blob, opciones: { contentType: string }): Promise<{ error: { message: string } | null }>;
			download(ruta: string): Promise<{ data: Blob | null; error: unknown }>;
		};
	};
	channel(nombre: string): Canal;
	removeChannel(canal: Canal): unknown;
	realtime: { setAuth(): Promise<void> };
};

const SIN_RESPUESTA = 'No pudimos completar la acción. Revisá tu conexión y volvé a intentar.';
const SIN_SUBIR = 'No pudimos subir la foto. Revisá tu conexión y volvé a intentar.';
const TOPE = 'Llegaste al límite de fotos por hoy.';
const TEXTOS: Record<string, string> = {
	SIN_SESION: 'Necesitás iniciar sesión.',
	CUENTA_RESTRINGIDA: 'Tu cuenta está suspendida.',
	NO_VERIFICADO: 'Verificá tu celular para continuar.',
	QR_NO_DISPONIBLE: 'Ese QR no se puede usar.',
};

export function crearFuenteCobros(cliente: ClienteCobros) {
	// Nunca se registra la respuesta: puede traer el contenido del QR, rutas o nombres.
	async function rpc(funcion: string, args?: Record<string, unknown>): Promise<{ ok: true; data: Record<string, unknown> } | Fallo> {
		try {
			const { data, error } = await cliente.rpc(funcion, args);
			if (!error && data && typeof data === 'object') {
				const r = data as Record<string, unknown>;
				if (r.ok === true) return { ok: true, data: r };
				const codigo = typeof r.codigo === 'string' ? r.codigo : null;
				const texto = (codigo && TEXTOS[codigo]) || (typeof r.error === 'string' ? r.error : SIN_RESPUESTA);
				return { ok: false, codigo, error: texto };
			}
		} catch {
			// Sin red: se trata igual que una respuesta vacía.
		}
		console.error(`cobros: ${funcion} falló`);
		return { ok: false, codigo: null, error: SIN_RESPUESTA };
	}
	const hecho = async (funcion: string, args: Record<string, unknown>): Promise<Hecho> => {
		const r = await rpc(funcion, args);
		return r.ok ? { ok: true } : r;
	};

	return {
		async leer(): Promise<{ ok: true; datos: MiQr } | Fallo> {
			const r = await rpc('mi_qr_cobro');
			if (!r.ok) return r;
			const d = r.data as unknown as MiQr;
			return {
				ok: true,
				datos: { vigente: d.vigente, nuevo: d.nuevo, espera: d.espera, esperando: Number(d.esperando), retenido: Number(d.retenido) },
			};
		},
		async subirImagen(bucket: Bucket, usuarioId: string, jpg: Blob): Promise<{ ok: true; ruta: string } | Fallo> {
			const ruta = `${usuarioId}/${uuid()}.jpg`;
			try {
				const { error } = await cliente.storage.from(bucket).upload(ruta, jpg, { contentType: 'image/jpeg' });
				if (!error) return { ok: true, ruta };
				return { ok: false, codigo: null, error: error.message.includes(TOPE) ? TOPE : SIN_SUBIR };
			} catch {
				return { ok: false, codigo: null, error: SIN_SUBIR };
			}
		},
		cargar: (qr: { ruta: string; contenido: string; vence: string; deOtraPersona: boolean }) =>
			hecho('cargar_qr_cobro', {
				p_imagen_path: qr.ruta, p_contenido: qr.contenido, p_vence_en: qr.vence,
				p_de_otra_persona: qr.deOtraPersona, p_sin_monto: true,
			}),
		enviarFotos: (qrId: string, titular: string, rutas: string[]) =>
			hecho('enviar_fotos_qr', { p_qr_id: qrId, p_titular_nombre: titular, p_fotos: rutas }),
		cancelar: (qrId: string) => hecho('cancelar_qr_cobro', { p_qr_id: qrId }),
		async bajarQr(ruta: string): Promise<Blob | null> {
			try {
				return (await cliente.storage.from('qr-cobro').download(ruta)).data;
			} catch {
				return null;
			}
		},
		suscribir(usuarioId: string, alCambiar: () => void) {
			let cerrado = false;
			let canal: Canal | undefined;
			const abrir = () => {
				if (cerrado) return;
				canal = cliente.channel(`qr-${uuid()}`)
					.on('postgres_changes', { event: '*', schema: 'public', table: 'qr_vendedor', filter: `vendedor_id=eq.${usuarioId}` }, alCambiar);
				canal.subscribe((estado) => { if (estado === 'SUBSCRIBED') alCambiar(); });
			};
			// Autenticar antes de unirse: un canal anónimo no recibe filas protegidas.
			void cliente.realtime.setAuth().then(abrir, abrir);
			return () => { cerrado = true; if (canal) void cliente.removeChannel(canal); };
		},
	};
}
export type FuenteCobros = ReturnType<typeof crearFuenteCobros>;

export function fuenteDelNavegador(): FuenteCobros | null {
	const cliente = createBrowserSupabaseClient();
	return cliente ? crearFuenteCobros(cliente as unknown as ClienteCobros) : null;
}
