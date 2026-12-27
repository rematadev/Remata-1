import { describe, expect, it } from 'vitest';
import { pasoVendedor, type DatosEntrega, type EnvioLeido } from './paso-vendedor';

const HORARIO = '2026-12-28T22:00:00Z'; // lunes 28, 18:00 en La Paz
const a = (minutos: number) => Date.parse(HORARIO) + minutos * 60_000;

const acordada = (cambios: Partial<NonNullable<DatosEntrega['coordinacion']>> = {}) => ({
  modalidad: 'delivery' as const, direccion: 'Calle 1', horario: HORARIO, paga_envio: 'comprador' as const,
  confirmado_comprador_en: 'x', confirmado_vendedor_en: 'x', revision: 1, ...cambios,
});
const liberada = () => acordada({ confirmado_comprador_en: null, confirmado_vendedor_en: null });
const envio = (cambios: Partial<EnvioLeido> = {}): EnvioLeido => ({
  id: 'e1', horario: HORARIO, paga: 'comprador', estado: 'por_cotizar', costo: null, falto: null, aprobado_en: null, ...cambios,
});
const datos = (cambios: Partial<DatosEntrega> = {}): DatosEntrega => ({
  orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, configurado: true,
  coordinacion: acordada(), envio: null, entrega: null, reclamoAbierto: false, cobro: { estado: 'retenido' }, ...cambios,
});
const paso = (cambios: Partial<DatosEntrega>, ahora = a(-300)) => pasoVendedor(datos(cambios), ahora);

describe('pasoVendedor', () => {
  it('sin horarios cargados, también con un live ya pagado', () => {
    expect(paso({ configurado: false, coordinacion: null })).toMatchObject({ tipo: 'sin_horarios', pagada: true });
    expect(paso({ configurado: false, coordinacion: null, cobro: null, orden: { estado: 'pendiente_coordinacion', live: true } }))
      .toMatchObject({ tipo: 'sin_horarios', pagada: true, guardada: false });
  });

  it('esperando que el comprador elija', () => {
    expect(paso({ coordinacion: null, cobro: null, orden: { estado: 'pendiente_coordinacion', live: false } }))
      .toMatchObject({ tipo: 'esperando_horario', pagada: false });
    // Orden pagada que volvió a 'coordinando'.
    expect(paso({ coordinacion: liberada(), orden: { estado: 'coordinando', live: false } }))
      .toMatchObject({ tipo: 'esperando_horario', pagada: true, guardada: true });
  });

  it('una propuesta a medias del flujo anterior espera que el comprador elija', () => {
    expect(paso({ coordinacion: acordada({ paga_envio: null, confirmado_vendedor_en: null }), cobro: null,
      orden: { estado: 'coordinando', live: false } })).toMatchObject({ tipo: 'esperando_horario' });
  });

  it('subasta sin pagar', () => {
    expect(paso({ cobro: null, orden: { estado: 'pago_pendiente', live: false } }).tipo).toBe('sin_pagar');
    // Sin proveedor de pagos la entrega sigue su curso.
    expect(paso({ cobro: null, pagosActivos: false, orden: { estado: 'pago_pendiente', live: false } }).tipo).toBe('agendada');
  });

  it('agendada hasta que la base crea el envío, también en un live ya pagado', () => {
    expect(paso({}).tipo).toBe('agendada');
    expect(paso({ cobro: null, orden: { estado: 'pago_confirmado', live: true } })).toMatchObject({ tipo: 'agendada', pagada: true });
  });

  it('cargar el costo y esperar la aprobación hasta la hora', () => {
    expect(paso({ envio: envio() }, a(-40)).tipo).toBe('cargar_costo');
    expect(paso({ envio: envio({ estado: 'por_aprobar', costo: 18 }) }, a(-40)).tipo).toBe('esperar_aprobacion');
    expect(paso({ envio: envio() }, a(0)).tipo).toBe('plazo_pasado');
    expect(paso({ envio: envio({ estado: 'por_aprobar', costo: 18 }) }, a(1)).tipo).toBe('plazo_pasado');
  });

  it('pedir el Yango se habilita 15 minutos antes y vence una hora después', () => {
    const aprobado = { envio: envio({ estado: 'aprobado', costo: 18, aprobado_en: 'x' }) };
    expect(paso(aprobado, a(-16))).toMatchObject({ tipo: 'pedir', habilitado: false });
    expect(paso(aprobado, a(-15))).toMatchObject({ tipo: 'pedir', habilitado: true });
    expect(paso(aprobado, a(59))).toMatchObject({ tipo: 'pedir', habilitado: true });
    expect(paso(aprobado, a(60)).tipo).toBe('plazo_pasado');
  });

  it('entregar el paquete: fallar recién desde la hora, y marcar solo con cobro', () => {
    const pedido = { envio: envio({ estado: 'pedido', costo: 18 }) };
    expect(paso(pedido, a(-5))).toMatchObject({ tipo: 'entregar', modo: 'yango', puedeFallar: false, puedeMarcar: true });
    expect(paso(pedido, a(0))).toMatchObject({ tipo: 'entregar', puedeFallar: true });
    expect(paso({ ...pedido, cobro: null }, a(0))).toMatchObject({ puedeMarcar: false });
  });

  it('retiro en persona salta de agendada a entregar', () => {
    const retiro = { coordinacion: acordada({ modalidad: 'pickup', direccion: null, paga_envio: null }) };
    expect(paso(retiro, a(-1)).tipo).toBe('agendada');
    expect(paso(retiro, a(0))).toMatchObject({ tipo: 'entregar', modo: 'retiro', puedeFallar: false });
  });

  it('coordinación vieja confirmada', () => {
    expect(paso({ coordinacion: acordada({ paga_envio: null }) }).tipo).toBe('acordado_anterior');
  });

  it.each([['comprador'], ['vendedor'], [null]] as const)('último envío no salió, faltó %s', (falto) => {
    expect(paso({ coordinacion: liberada(), envio: envio({ estado: 'no_salio', falto }), orden: { estado: 'coordinando', live: false } }))
      .toMatchObject({ tipo: 'no_salio', falto });
  });

  it('viaje fallido', () => {
    expect(paso({ coordinacion: liberada(), envio: envio({ estado: 'fallido', falto: 'comprador' }) }))
      .toMatchObject({ tipo: 'fallido', falto: 'comprador' });
  });

  it('un envío de otro horario no cuenta', () => {
    const viejo = envio({ estado: 'no_salio', horario: '2026-12-27T22:00:00Z' });
    expect(paso({ coordinacion: liberada(), envio: viejo }).tipo).toBe('esperando_horario');
    expect(paso({ envio: envio({ estado: 'cancelado' }) }).tipo).toBe('agendada');
  });

  it('entregado y, pasadas las 24 horas, lo revisa Remata', () => {
    const entrega = { registrada_en: '2026-12-28T22:31:00Z', libera_en: '2026-12-29T22:31:00Z' };
    const cambios = { entrega, orden: { estado: 'entregado' as const, live: false } };
    expect(paso(cambios, a(60)).tipo).toBe('entregado');
    expect(paso(cambios, Date.parse(entrega.libera_en)).tipo).toBe('sin_respuesta');
  });

  it('reclamo abierto, con o sin entrega', () => {
    expect(paso({ reclamoAbierto: true, cobro: { estado: 'frenado' } }).tipo).toBe('reclamo');
  });

  it('cobro liberado, devuelto y orden cancelada', () => {
    expect(paso({ cobro: { estado: 'por_pagar' } })).toMatchObject({ tipo: 'liberado', enviado: false });
    expect(paso({ cobro: { estado: 'pagado' } })).toMatchObject({ tipo: 'liberado', enviado: true });
    expect(paso({ cobro: { estado: 'devuelto' }, orden: { estado: 'cancelada', live: false } }).tipo).toBe('devuelto');
    expect(paso({ cobro: null, orden: { estado: 'cancelada', live: false } }).tipo).toBe('cancelada');
  });
});
