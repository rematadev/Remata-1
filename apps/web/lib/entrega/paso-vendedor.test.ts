import { describe, expect, it } from 'vitest';
import { pasoVendedor, type DatosEntrega } from './paso-vendedor';

const AHORA = Date.parse('2026-12-28T20:00:00Z');
const paso = (cambios: Partial<DatosEntrega> = {}, ahora = AHORA) => pasoVendedor({
  orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, coordinacion: null, entrega: null,
  reclamoAbierto: false, cobro: { estado: 'retenido' }, ...cambios,
}, ahora);

describe('pasoVendedor', () => {
  it('pagada: por entregar y ya se puede marcar, elija o no', () => {
    expect(paso()).toMatchObject({ tipo: 'por_entregar', pagada: true, guardada: true, puedeMarcar: true });
  });

  it('subasta sin pagar', () => {
    const sinPago = { cobro: null, orden: { estado: 'pago_pendiente' as const, live: false } };
    expect(paso(sinPago)).toMatchObject({ tipo: 'sin_pagar', pagada: false });
    // Sin proveedor de pagos se coordina igual, pero no hay nada que marcar.
    expect(paso({ ...sinPago, pagosActivos: false })).toMatchObject({ tipo: 'por_entregar', puedeMarcar: false });
  });

  it('un live ya viene pagado', () => {
    expect(paso({ cobro: null, orden: { estado: 'pago_confirmado', live: true } })).toMatchObject({ tipo: 'por_entregar', pagada: true });
  });

  it('entregado y, pasadas las 24 horas, lo revisa Remata', () => {
    const entrega = { registrada_en: '2026-12-28T22:31:00Z', libera_en: '2026-12-29T22:31:00Z' };
    const cambios = { entrega, orden: { estado: 'entregado' as const, live: false } };
    expect(paso(cambios).tipo).toBe('entregado');
    expect(paso(cambios, Date.parse(entrega.libera_en)).tipo).toBe('sin_respuesta');
  });

  it('reclamo, cobro liberado, devuelto y orden cancelada', () => {
    expect(paso({ reclamoAbierto: true, cobro: { estado: 'frenado' } }).tipo).toBe('reclamo');
    expect(paso({ cobro: { estado: 'por_pagar' } })).toMatchObject({ tipo: 'liberado', enviado: false });
    expect(paso({ cobro: { estado: 'pagado' } })).toMatchObject({ tipo: 'liberado', enviado: true });
    expect(paso({ cobro: { estado: 'devuelto' }, orden: { estado: 'cancelada', live: false } }).tipo).toBe('devuelto');
    expect(paso({ cobro: null, orden: { estado: 'cancelada', live: false } }).tipo).toBe('cancelada');
    expect(paso({ cobro: null, orden: { estado: 'completada', live: false } }).tipo).toBe('cerrada');
  });
});

describe('plazo para pagar', () => {
  const orden = (extra: object) => ({ cobro: null, orden: { estado: 'pago_pendiente' as const, live: false, ...extra } });

  it('vencido sin pagar lo dice', () => {
    expect(paso(orden({ vencePagoEn: '2026-12-28T20:00:01Z' })).tipo).toBe('sin_pagar');
    expect(paso(orden({ vencePagoEn: '2026-12-28T20:00:00Z' })).tipo).toBe('plazo_vencido');
  });

  it('cancelada sin pago, aunque haya entrado un pago tarde', () => {
    expect(paso({ cobro: { estado: 'devuelto' }, orden: { estado: 'cancelada', live: false, sinPago: true } }).tipo).toBe('cancelada');
  });
});
