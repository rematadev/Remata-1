import { franjaTexto } from './horario-texto';
import type { DatosEntrega, PasoVendedor } from './paso-vendedor';

/** En qué está una venta, en una línea. */
export function resumenPaso(paso: PasoVendedor, { coordinacion: c }: DatosEntrega, quien: string): string {
	switch (paso.tipo) {
		case 'plazo_vencido':
		case 'sin_pagar': return `Falta que ${quien} pague`;
		case 'por_entregar':
			if (c?.forma === 'punto') return `Entregá: ${franjaTexto(c.horario!, c.horario_fin!)}`;
			return c?.forma ? 'Coordinen por WhatsApp' : `${quien} todavía no eligió la entrega`;
		default: return 'Mirá cómo quedó la venta';
	}
}
