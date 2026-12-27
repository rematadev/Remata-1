import { describe, expect, it } from 'vitest';
import type { Compra } from '@/lib/recepcion/leer';
import { pasoComprador, type DatosCompra } from './paso-comprador';

const AHORA = Date.parse('2026-12-28T20:00:00Z');
const en = (min: number) => new Date(AHORA + min * 60_000).toISOString();

const compra = (extra: Partial<Compra> = {}): Compra => ({
  orden: { estado: 'pago_confirmado' },
  pago: { monto: 300, moneda: 'BOB', pagado_en: en(-60) },
  devuelta: false, fase: 'camino', entrega: null, reclamo: null, resolucion: null, ...extra,
});

type Cambios = Partial<Omit<DatosCompra, 'envio' | 'coordinacion'>> & {
  horario?: string;
  coordinacion?: Partial<NonNullable<DatosCompra['coordinacion']>> | null;
  envio?: Partial<NonNullable<DatosCompra['envio']>> | null;
};
function datos({ horario = en(40), coordinacion = {}, envio = null, ...cambios }: Cambios = {}): DatosCompra {
  return {
    orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, monto: 300, compra: compra(), direccionRetiro: null,
    coordinacion: coordinacion && {
      modalidad: 'delivery', direccion: 'Calle 1', horario, paga_envio: 'comprador',
      confirmado_comprador_en: 'x', confirmado_vendedor_en: 'x', revision: 1, ...coordinacion,
    },
    envio: envio && { id: 'e1', horario, paga: 'comprador', estado: 'por_cotizar', costo: null, falto: null, aprobado_en: null, ...envio },
    ...cambios,
  };
}
const paso = (c: Cambios = {}) => pasoComprador(datos(c), AHORA);
const sinHorario = { confirmado_comprador_en: null, confirmado_vendedor_en: null };

describe('pasoComprador', () => {
  it('sin horario, o con una propuesta a medias, elige', () => {
    expect(paso({ coordinacion: null, orden: { estado: 'pendiente_coordinacion', live: false } }).tipo).toBe('elegir');
    expect(paso({ coordinacion: { confirmado_vendedor_en: null } }).tipo).toBe('elegir');
  });

  it('falta pagar solo con los pagos activos', () => {
    const base: Cambios = { compra: null, orden: { estado: 'pago_pendiente', live: false } };
    expect(paso(base)).toMatchObject({ tipo: 'falta_pagar', puedeCambiar: true, guardada: false });
    expect(paso({ ...base, pagosActivos: false }).tipo).toBe('agendada');
  });

  it.each([
    ['por_cotizar', 'esperando_costo'], ['por_aprobar', 'aprobar_costo'], ['aprobado', 'esperar_salida'], ['pedido', 'en_camino'],
  ] as const)('envío %s: %s', (estado, tipo) => {
    expect(paso({ envio: { estado, costo: 18 } }).tipo).toBe(tipo);
  });

  it('con el plazo pasado no deja aprobar; el aprobado espera una hora más', () => {
    expect(paso({ horario: en(0), envio: { estado: 'por_aprobar', costo: 18 } }).tipo).toBe('plazo_pasado');
    expect(paso({ horario: en(-59), envio: { estado: 'aprobado' } }).tipo).toBe('esperar_salida');
    expect(paso({ horario: en(-60), envio: { estado: 'aprobado' } }).tipo).toBe('plazo_pasado');
  });

  it('con el Yango pedido no se cambia, y el envío de otro horario no cuenta', () => {
    expect(paso({ envio: { estado: 'pedido' } }).puedeCambiar).toBe(false);
    expect(paso({ envio: { estado: 'pedido', horario: en(-900) } }).tipo).toBe('agendada');
  });

  it('retiro en persona: agendada y después retirar, donde ya se puede confirmar', () => {
    expect(paso({ coordinacion: { modalidad: 'pickup' } })).toMatchObject({ tipo: 'agendada', puedeConfirmar: false });
    expect(paso({ horario: en(0), coordinacion: { modalidad: 'pickup' } })).toMatchObject({ tipo: 'retirar', puedeConfirmar: true });
  });

  it('el "sí" vale con el Yango pedido; el "no" recién desde la hora', () => {
    expect(paso({ envio: { estado: 'pedido' } })).toMatchObject({ puedeConfirmar: true, puedeNoLlego: false });
    expect(paso({ horario: en(-1), envio: { estado: 'pedido' } }).puedeNoLlego).toBe(true);
  });

  it('sin horario se puede avisar a los 3 días de pagar, y con horario por venir a los 7', () => {
    const pagada = (dias: number) => compra({ pago: { monto: 300, moneda: 'BOB', pagado_en: en(-dias * 1440) } });
    expect(paso({ coordinacion: null, compra: pagada(2) }).puedeNoLlego).toBe(false);
    expect(paso({ coordinacion: null, compra: pagada(3) }).puedeNoLlego).toBe(true);
    expect(paso({ horario: en(600), compra: pagada(6) }).puedeNoLlego).toBe(false);
    expect(paso({ horario: en(600), compra: pagada(7) }).puedeNoLlego).toBe(true);
  });

  it('sin pago no se responde nada', () => {
    expect(paso({ compra: null, pagosActivos: false, horario: en(-5), envio: { estado: 'pedido' } }))
      .toMatchObject({ tipo: 'en_camino', puedeConfirmar: false, puedeNoLlego: false });
  });

  it.each(['no_salio', 'fallido'] as const)('viaje %s del horario liberado', (estado) => {
    expect(paso({ coordinacion: sinHorario, envio: { estado, falto: 'vendedor' } }))
      .toMatchObject({ tipo: 'no_salio', viaje: estado, falto: 'vendedor' });
  });

  const entrega = { foto_path: null, registrada_en: en(-10), libera_en: en(1430) };
  const reclamo = (motivo: string) => ({
    motivo, texto: null, fotos: [], estado: 'abierto', created_at: en(-1), vendedor_vence_en: en(10), remata_vence_en: en(20),
    version_texto: null, version_fotos: [], version_en: null,
  });

  it('entregado pregunta, también vencidas las 24 horas', () => {
    expect(paso({ compra: compra({ fase: 'entregado', entrega }) }))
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
