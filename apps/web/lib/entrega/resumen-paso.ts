import { franjaTexto, horaLaPaz } from './horario-texto';
import type { DatosEntrega, PasoVendedor } from './paso-vendedor';

/** En qué está una venta, en una línea. */
export function resumenPaso(paso: PasoVendedor, { coordinacion }: DatosEntrega, quien: string): string {
	const horario = coordinacion?.horario ?? '';
	switch (paso.tipo) {
		case 'sin_horarios': return 'Cargá tus días de entrega';
		case 'esperando_horario': return `Esperando que ${quien} elija el horario`;
		case 'propuesta': return 'Revisá el horario propuesto';
		case 'sin_pagar': return `Falta que ${quien} pague`;
		case 'agendada': return `Entrega agendada: ${franjaTexto(horario)}`;
		case 'cargar_costo': return `Cargá el costo del Yango antes de las ${horaLaPaz(horario)}`;
		case 'esperar_aprobacion': return `Esperando que ${quien} apruebe el costo`;
		case 'pedir': return `Pedí el Yango a las ${horaLaPaz(Date.parse(horario) - 15 * 60_000)}`;
		case 'entregar': return paso.modo === 'retiro' ? `Entregale el paquete a ${quien}` : 'Dale el paquete al repartidor';
		case 'acordado_anterior': return `Entrega acordada: ${franjaTexto(horario)}`;
		case 'plazo_pasado': return 'Se pasó la hora del envío';
		case 'no_salio': return 'El envío no salió';
		case 'fallido': return 'No se pudo entregar';
		default: return 'Mirá cómo quedó la venta';
	}
}
