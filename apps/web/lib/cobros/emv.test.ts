import { describe, expect, it } from 'vitest';
import { montoDelQr } from './emv';

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;
const emv = (...extra: string[]) => [campo('00', '01'), campo('26', campo('00', 'bo.banco') + campo('01', '5403999')), campo('53', '068'), ...extra, campo('58', 'BO'), campo('59', 'VALERIA ROJAS'), campo('63', 'ABCD')].join('');

describe('montoDelQr', () => {
	it('lee el monto del campo 54', () => {
		expect(montoDelQr(emv(campo('54', '150.00')))).toBe('150.00');
		expect(montoDelQr(emv(campo('54', '7')))).toBe('7');
	});

	it('sin campo 54 no hay monto, aunque "54" aparezca dentro de otro campo', () => {
		expect(montoDelQr(emv())).toBeNull();
	});

	it('no inventa nada si no es EMV', () => {
		for (const contenido of ['https://banco.bo/pagar?monto=150', '5406150.00', '', 'eyJxciI6IjEifQ==']) expect(montoDelQr(contenido)).toBeNull();
	});

	it('descarta un TLV mal formado', () => {
		for (const contenido of [
			'0002015406150', // el largo se pasa del final
			'000201549915', // largo imposible
			'000201XX0212', // etiqueta que no es número
			'0002015402ab', // monto que no es número
			'000201540150001', // sobra un resto
			emv(campo('54', '1'.repeat(14))),
		]) expect(montoDelQr(contenido)).toBeNull();
	});
});
