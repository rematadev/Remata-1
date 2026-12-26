// Datos y fuente falsa para las pruebas de cobros.
import { vi } from 'vitest';
import type { MiQr, QrResumen } from '@/lib/cobros/fuente';

export const qr = (cambios: Partial<QrResumen> = {}): QrResumen => ({
	qr_id: 'q1', estado: 'aprobado', imagen_path: 'u1/a.jpg', vence_en: '2028-12-26', vencido: false, por_vencer: false,
	de_otra_persona: false, titular_nombre: null, motivo: null, enviado_en: '2026-12-26T20:00:00Z',
	revision_vence_en: '2026-12-27T20:00:00Z', rige_desde: '2026-12-20T12:00:00Z', fotos_borradas: null, ...cambios,
});

export const miQr = (cambios: Partial<MiQr> = {}): MiQr => ({ vigente: null, nuevo: null, espera: 'sin_qr', esperando: 0, retenido: 0, ...cambios });

export function fuenteFalsa(datos: MiQr = miQr()) {
	return {
		leer: vi.fn().mockResolvedValue({ ok: true, datos }),
		subirImagen: vi.fn().mockImplementation(async () => ({ ok: true, ruta: `u1/${Math.random()}.jpg` })),
		cargar: vi.fn().mockResolvedValue({ ok: true }),
		enviarFotos: vi.fn().mockResolvedValue({ ok: true }),
		cancelar: vi.fn().mockResolvedValue({ ok: true }),
		bajarQr: vi.fn().mockResolvedValue(new Blob(['qr'])),
		suscribir: vi.fn().mockReturnValue(vi.fn()),
	};
}

export function simularUrls() {
	let n = 0;
	const crear = vi.fn(() => `blob:${++n}`);
	const soltar = vi.fn();
	vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: crear, revokeObjectURL: soltar }));
	return { crear, soltar };
}
