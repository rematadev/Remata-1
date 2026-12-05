import { describe, expect, it } from 'vitest';
import { derivarAccionCoordinacion, derivarEstadosPasos } from './pasos';
import type { CoordinacionEntrega } from './types';

const COMPRADOR = 'comp-1';
const VENDEDOR = 'vend-1';

function coordinacion(parcial: Partial<CoordinacionEntrega> = {}): CoordinacionEntrega {
  return {
    ordenId: 'ord-1',
    modalidad: 'delivery',
    direccion: 'Av. Banzer 123',
    horario: '2026-12-06T15:00:00.000Z',
    propuestoPor: COMPRADOR,
    confirmadoCompradorEn: '2026-12-05T12:00:00.000Z',
    confirmadoVendedorEn: null,
    revision: 1,
    ...parcial,
  };
}

describe('derivarEstadosPasos', () => {
  it('sin propuesta: paso 1 activo, el resto futuro', () => {
    expect(derivarEstadosPasos('pendiente_coordinacion', null, false)).toEqual({
      propuesta: 'activo',
      modalidad: 'futuro',
      confirmacion: 'futuro',
      pago: 'futuro',
      entrega: 'futuro',
      calificacion: 'futuro',
    });
  });

  it('coordinando con propuesta: pasos 1 y 2 completos, confirmación activa', () => {
    expect(derivarEstadosPasos('coordinando', coordinacion(), false)).toEqual({
      propuesta: 'completado',
      modalidad: 'completado',
      confirmacion: 'activo',
      pago: 'futuro',
      entrega: 'futuro',
      calificacion: 'futuro',
    });
  });

  it('pago_pendiente: confirmación completa y pago activo', () => {
    const c = coordinacion({ confirmadoVendedorEn: '2026-12-05T13:00:00.000Z' });
    expect(derivarEstadosPasos('pago_pendiente', c, false)).toEqual({
      propuesta: 'completado',
      modalidad: 'completado',
      confirmacion: 'completado',
      pago: 'activo',
      entrega: 'futuro',
      calificacion: 'futuro',
    });
  });

  it('en_camino y entregado avanzan pago y entrega', () => {
    const c = coordinacion({ confirmadoVendedorEn: '2026-12-05T13:00:00.000Z' });
    expect(derivarEstadosPasos('en_camino', c, false)).toMatchObject({ pago: 'completado', entrega: 'activo' });
    expect(derivarEstadosPasos('entregado', c, false)).toMatchObject({ pago: 'completado', entrega: 'completado' });
  });

  it('la calificación se marca completa cuando ya se calificó', () => {
    expect(derivarEstadosPasos('pendiente_coordinacion', null, true).calificacion).toBe('completado');
  });

  it('una orden cancelada no tiene pasos activos', () => {
    const estados = derivarEstadosPasos('cancelada', null, false);
    expect(Object.values(estados)).not.toContain('activo');
  });
});

describe('derivarAccionCoordinacion', () => {
  it('sin propuesta: el comprador propone, el vendedor espera', () => {
    expect(derivarAccionCoordinacion({ estado: 'pendiente_coordinacion', coordinacion: null, usuarioId: COMPRADOR, esComprador: true })).toBe('proponer');
    expect(derivarAccionCoordinacion({ estado: 'pendiente_coordinacion', coordinacion: null, usuarioId: VENDEDOR, esComprador: false })).toBe('esperar_propuesta');
  });

  it('con propuesta del comprador: el vendedor confirma o contrapropone, el comprador espera', () => {
    const c = coordinacion();
    expect(derivarAccionCoordinacion({ estado: 'coordinando', coordinacion: c, usuarioId: VENDEDOR, esComprador: false })).toBe('confirmar');
    expect(derivarAccionCoordinacion({ estado: 'coordinando', coordinacion: c, usuarioId: COMPRADOR, esComprador: true })).toBe('esperar_confirmacion');
  });

  it('con contrapropuesta del vendedor: el comprador confirma', () => {
    const c = coordinacion({ propuestoPor: VENDEDOR, confirmadoCompradorEn: null, confirmadoVendedorEn: '2026-12-05T13:00:00.000Z' });
    expect(derivarAccionCoordinacion({ estado: 'coordinando', coordinacion: c, usuarioId: COMPRADOR, esComprador: true })).toBe('confirmar');
  });

  it('ambas confirmaciones: coordinación cerrada', () => {
    const c = coordinacion({ confirmadoVendedorEn: '2026-12-05T13:00:00.000Z' });
    expect(derivarAccionCoordinacion({ estado: 'pago_pendiente', coordinacion: c, usuarioId: COMPRADOR, esComprador: true })).toBe('confirmada');
  });

  it('una orden fuera de coordinación sin propuesta no permite acciones', () => {
    expect(derivarAccionCoordinacion({ estado: 'cancelada', coordinacion: null, usuarioId: COMPRADOR, esComprador: true })).toBe('cerrada');
  });
});
