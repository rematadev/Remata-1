import { describe, expect, it } from 'vitest';
import type { Compra } from '@/lib/recepcion/leer';
import { pasoComprador, type DatosCompra } from './paso-comprador';
import type { CoordinacionLeida } from './paso-vendedor';

const AHORA = Date.parse('2026-12-28T20:00:00Z');
const en = (min: number) => new Date(AHORA + min * 60_000).toISOString();

const compra = (extra: Partial<Compra> = {}): Compra => ({
  orden: { estado: 'pago_confirmado' },
  pago: { monto: 300, moneda: 'BOB', pagado_en: en(-60) },
  devuelta: false, fase: 'camino', entrega: null, reclamo: null, resolucion: null, ...extra,
});
const punto = (inicio = 40, fin = inicio + 120): CoordinacionLeida => ({ forma: 'punto', horario: en(inicio), horario_fin: en(fin), lugar: 'Plaza' });
const coordinar: CoordinacionLeida = { forma: 'coordinar', horario: null, horario_fin: null, lugar: null };

const paso = (cambios: Partial<DatosCompra> = {}) => pasoComprador({
  orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, monto: 300, compra: compra(), coordinacion: punto(), ...cambios,
}, AHORA);

describe('pasoComprador', () => {
  it('sin elección elige; con una, la muestra', () => {
    expect(paso({ coordinacion: null }).tipo).toBe('elegir');
    expect(paso({ coordinacion: { ...coordinar, forma: null } }).tipo).toBe('elegir');
    expect(paso().tipo).toBe('elegido');
    expect(paso({ coordinacion: coordinar }).tipo).toBe('elegido');
  });

  it('una subasta sin pagar paga primero, salvo sin proveedor de pagos', () => {
    const base: Partial<DatosCompra> = { compra: null, coordinacion: null, orden: { estado: 'pago_pendiente', live: false } };
    expect(paso(base)).toMatchObject({ tipo: 'falta_pagar', guardada: false });
    expect(paso({ ...base, pagosActivos: false }).tipo).toBe('elegir');
  });

  it('con punto, "ya lo recibí" desde que empieza la franja y "todavía no" desde que termina', () => {
    expect(paso({ coordinacion: punto(1) })).toMatchObject({ puedeConfirmar: false, puedeNoLlego: false });
    expect(paso({ coordinacion: punto(0) })).toMatchObject({ puedeConfirmar: true, puedeNoLlego: false });
    expect(paso({ coordinacion: punto(-120, 0) })).toMatchObject({ puedeConfirmar: true, puedeNoLlego: true });
  });

  it('coordinando, "ya lo recibí" enseguida y "todavía no" a los 3 días', () => {
    const pagada = (dias: number) => compra({ pago: { monto: 300, moneda: 'BOB', pagado_en: en(-dias * 1440) } });
    expect(paso({ coordinacion: coordinar, compra: pagada(2) })).toMatchObject({ puedeConfirmar: true, puedeNoLlego: false });
    expect(paso({ coordinacion: coordinar, compra: pagada(3) }).puedeNoLlego).toBe(true);
  });

  it('sin elección no se confirma; "todavía no" a los 3 días', () => {
    const pagada = (dias: number) => compra({ pago: { monto: 300, moneda: 'BOB', pagado_en: en(-dias * 1440) } });
    expect(paso({ coordinacion: null, compra: pagada(2) })).toMatchObject({ puedeConfirmar: false, puedeNoLlego: false });
    expect(paso({ coordinacion: null, compra: pagada(3) })).toMatchObject({ puedeConfirmar: false, puedeNoLlego: true });
  });

  it('a los 7 días de pagar se puede avisar aunque la franja no haya pasado', () => {
    const pagada = (dias: number) => compra({ pago: { monto: 300, moneda: 'BOB', pagado_en: en(-dias * 1440) } });
    expect(paso({ coordinacion: punto(600), compra: pagada(6) }).puedeNoLlego).toBe(false);
    expect(paso({ coordinacion: punto(600), compra: pagada(7) }).puedeNoLlego).toBe(true);
  });

  it('sin pago no se responde nada', () => {
    expect(paso({ compra: null, pagosActivos: false, coordinacion: punto(-200) }))
      .toMatchObject({ tipo: 'elegido', puedeConfirmar: false, puedeNoLlego: false });
  });

  const entrega = { foto_path: null, registrada_en: en(-10), libera_en: en(1430) };
  const reclamo = (motivo: string) => ({
    motivo, texto: null, fotos: [], estado: 'abierto', created_at: en(-1), vendedor_vence_en: en(10), remata_vence_en: en(20),
    version_texto: null, version_fotos: [], version_en: null,
  });

  it('entregado pregunta, también vencidas las 24 horas y sin elección', () => {
    expect(paso({ coordinacion: null, compra: compra({ fase: 'entregado', entrega }) }))
      .toMatchObject({ tipo: 'te_llego', vencido: false, puedeConfirmar: true, puedeNoLlego: true });
    expect(paso({ compra: compra({ fase: 'entregado', entrega: { ...entrega, libera_en: en(0) } }) })).toMatchObject({ vencido: true });
  });

  it('los finales los decide la compra', () => {
    expect(paso({ compra: compra({ fase: 'revision', reclamo: reclamo('no_llego') }) }))
      .toMatchObject({ tipo: 'no_llego', puedeConfirmar: true, puedeNoLlego: false });
    expect(paso({ compra: compra({ fase: 'revision', entrega, reclamo: reclamo('roto') }) }).tipo).toBe('reclamo');
    expect(paso({ compra: compra({ fase: 'terminado' }) }).tipo).toBe('recibido');
    expect(paso({ compra: compra({ fase: 'terminado', resolucion: { decision: 'pagar_vendedor', explicacion: 'x', created_at: en(0) } }) }).tipo).toBe('resuelto');
    expect(paso({ compra: compra({ fase: 'devolucion' }) })).toMatchObject({ tipo: 'devuelto', guardada: false });
    expect(paso({ compra: compra({ fase: 'cancelada' }) }).tipo).toBe('cancelada');
    expect(paso({ compra: null, orden: { estado: 'completada', live: false } }).tipo).toBe('cerrada');
    expect(paso({ compra: null, orden: { estado: 'cancelada', live: false } }).tipo).toBe('cancelada');
  });
});

describe('plazo para pagar', () => {
  const sinPagar = (vencePagoEn: string | null, qrVence?: string) => paso({
    compra: null, coordinacion: null, orden: { estado: 'pago_pendiente', live: false, vencePagoEn }, qrVence,
  }).tipo;

  it('vencido y sin QR vigente no se ofrece pagar', () => {
    expect(sinPagar(null)).toBe('falta_pagar');
    expect(sinPagar(en(1))).toBe('falta_pagar');
    expect(sinPagar(en(0))).toBe('plazo_vencido');
    expect(sinPagar(en(-1), en(-1))).toBe('plazo_vencido');
    expect(sinPagar(en(-1), en(5))).toBe('falta_pagar');
  });
});
