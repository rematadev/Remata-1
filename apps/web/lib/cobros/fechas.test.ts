import { describe, expect, it } from 'vitest';
import { diasHasta, errorVencimiento, fechaHora, fechaLarga, fechaPapel, hoyLaPaz, limitesVencimiento } from './fechas';

describe('fechas del QR', () => {
	it('toma el día de La Paz, no el UTC', () => {
		expect(hoyLaPaz(new Date('2026-12-27T03:59:00Z'))).toBe('2026-12-26');
		expect(hoyLaPaz(new Date('2026-12-27T04:00:00Z'))).toBe('2026-12-27');
	});

	it('acepta entre 1 mes y 2 años desde hoy, sin desbordar fines de mes', () => {
		expect(limitesVencimiento('2026-12-26')).toEqual({ min: '2027-01-26', max: '2028-12-26' });
		expect(limitesVencimiento('2027-01-31').min).toBe('2027-02-28');
		expect(limitesVencimiento('2028-02-29').max).toBe('2030-02-28');
	});

	it('explica qué está mal en la fecha', () => {
		const hoy = '2026-12-26';
		expect(errorVencimiento('', hoy)).toBe('Escribí la fecha de vencimiento.');
		expect(errorVencimiento('2027-01-25', hoy)).toBe('Ese QR vence en menos de un mes. Creá uno con vencimiento de 2 años.');
		expect(errorVencimiento('2028-12-27', hoy)).toBe('La fecha no puede pasar de 2 años desde hoy.');
		expect(errorVencimiento('2027-01-26', hoy)).toBeNull();
		expect(errorVencimiento('2028-12-26', hoy)).toBeNull();
	});

	it('escribe las fechas como se leen acá', () => {
		expect(fechaLarga('2028-12-26')).toBe('26 de diciembre de 2028');
		expect(fechaPapel('2026-12-06')).toBe('06/12/2026');
		expect(fechaHora('2026-12-27T20:00:00Z')).toBe('domingo 27 de diciembre a las 16:00');
		expect(diasHasta('2027-01-07', '2026-12-26')).toBe(12);
	});
});
