import { describe, expect, it } from 'vitest';
import { mensajeDeConfirmacion, ordenar, urgentes } from './reservas';
import type { ReservaVendedor } from './types';

const ahora = Date.parse('2026-12-23T12:00:00Z');
const reserva = (id: string, minutos: number, aviso = false): ReservaVendedor => ({
  id, liveId: 'l', liveProductoId: `p-${id}`, precio: 100, moneda: 'BOB',
  venceEn: new Date(ahora + minutos * 60_000).toISOString(),
  pagoReportadoEn: aviso ? new Date(ahora).toISOString() : null,
  enSubasta: false, titulo: id, foto: null, compradorNombre: 'Rodrigo G.',
});

describe('mensaje de reserva vencida al confirmar', () => {
  it('no duplica el punto de un nombre abreviado', () => {
    expect(mensajeDeConfirmacion('RESERVA_VENCIDA', '', 'Diego R.')).toMatch(/devolvérsela a Diego R\.$/);
  });
});

describe('reservas del vendedor', () => {
  it('primero las que avisaron el pago y después las que vencen antes, sin mutar la lista', () => {
    const lista = [reserva('a', 2), reserva('b', 10, true), reserva('c', 4, true), reserva('d', 1)];
    expect(ordenar(lista).map((r) => r.id)).toEqual(['c', 'b', 'd', 'a']);
    expect(lista.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('es urgente solo con pago avisado, hasta 3 minutos y sin vencer', () => {
    const lista = [reserva('justo', 3, true), reserva('lejos', 3.1, true), reserva('sin-aviso', 1), reserva('vencida', 0, true)];
    expect(urgentes(lista, ahora).map((r) => r.id)).toEqual(['justo']);
  });

  it('explica una reserva vencida y qué hacer con la plata', () => {
    const texto = mensajeDeConfirmacion('RESERVA_VENCIDA', 'La reserva venció.', 'Rodrigo G.');
    expect(texto).toContain('venció');
    expect(texto).toContain('volvió a estar en venta');
    expect(texto).toContain('devolvérsela a Rodrigo G.');
    expect(mensajeDeConfirmacion('RESERVA_CERRADA', 'La reserva ya está cerrada.', 'X')).toBe('La reserva ya está cerrada.');
  });
});
