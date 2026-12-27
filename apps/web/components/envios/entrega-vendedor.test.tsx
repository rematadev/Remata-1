import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VentaLeida } from '@/lib/entrega/leer-vendedor';

const { leer, llamar } = vi.hoisted(() => ({ leer: vi.fn(), llamar: vi.fn() }));
vi.mock('@/lib/entrega/leer-vendedor', () => ({ leerVenta: leer }));
vi.mock('@/lib/entrega/rpc', () => ({ llamar }));
vi.mock('@/lib/evidencia/fuente', () => ({ evidenciaDelNavegador: () => null }));
vi.mock('@/lib/lives/feed/reloj', () => ({
  crearReloj: () => ({ ahora: () => Date.now(), ajustar: () => {} }),
  sincronizarConServidor: async () => {},
}));

import { EntregaVendedor } from './entrega-vendedor';

const enMinutos = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

type Cambios = Partial<Omit<VentaLeida, 'envio'>> & { horario?: string; envio?: Partial<NonNullable<VentaLeida['envio']>> | null };

function venta({ horario = enMinutos(40), envio = {}, ...cambios }: Cambios = {}): VentaLeida {
  return {
    orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, configurado: true,
    coordinacion: {
      modalidad: 'delivery', direccion: 'Calle Los Tajibos 120', horario, paga_envio: 'comprador',
      confirmado_comprador_en: 'x', confirmado_vendedor_en: 'x', revision: 1,
    },
    envio: envio && { id: 'e1', horario, paga: 'comprador', estado: 'por_cotizar', costo: null, falto: null, aprobado_en: null, ...envio },
    entrega: null, reclamoAbierto: false, cobro: { estado: 'retenido' },
    comprador: 'Diego Suárez', direccionRetiro: 'Av. San Martín 455', monto: 300,
    cuentas: { comision: 30, neto: 270, pagado_en: '2026-12-28T13:12:00Z' },
    ...cambios,
  };
}

async function abrir(datos: VentaLeida) {
  leer.mockResolvedValue(datos);
  render(<EntregaVendedor ordenId="o1" usuarioId="u1" titulo="Lámpara de pie" propuesta={<p>panel anterior</p>} />);
  await screen.findByRole('heading', { level: 1 });
}
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const texto = () => document.body.textContent ?? '';

beforeEach(() => { llamar.mockResolvedValue({ ok: true, data: {} }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('EntregaVendedor', () => {
  it('carga el costo y lo manda una sola vez', async () => {
    await abrir(venta());
    expect(titulo()).toBe('¿Cuánto marca Yango?');
    expect(texto()).toContain('Calle Los Tajibos 120');
    fireEvent.change(screen.getByLabelText('Costo del Yango, en Bs'), { target: { value: '18,5' } });
    const boton = screen.getByRole('button', { name: 'Enviar a Diego para que lo apruebe' });
    fireEvent.click(boton);
    fireEvent.click(boton);
    await vi.waitFor(() => expect(leer).toHaveBeenCalledTimes(2));
    expect(llamar.mock.calls).toEqual([['informar_costo_envio', { p_envio_id: 'e1', p_costo: 18.5 }]]);
  });

  it('un costo fuera de rango no llega a la base', async () => {
    await abrir(venta());
    fireEvent.change(screen.getByLabelText('Costo del Yango, en Bs'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar a Diego para que lo apruebe' }));
    expect(screen.getByRole('alert').textContent).toContain('de Bs 1 a Bs 999');
    expect(llamar).not.toHaveBeenCalled();
  });

  it('“Cambió el precio” vuelve al costo, ya cargado', async () => {
    await abrir(venta({ envio: { estado: 'por_aprobar', costo: 18 } }));
    expect(titulo()).toBe('Esperá a que Diego apruebe');
    expect(texto()).not.toContain('Calle Los Tajibos 120');
    fireEvent.click(screen.getByRole('button', { name: 'Cambió el precio' }));
    expect((screen.getByLabelText('Costo del Yango, en Bs') as HTMLInputElement).value).toBe('18');
  });

  it('ante un rechazo muestra el mensaje y el paso actual', async () => {
    llamar.mockResolvedValue({ ok: false, codigo: 'PLAZO_VENCIDO', mensaje: 'Ya pasó la hora para cargar el costo.' });
    await abrir(venta());
    leer.mockResolvedValue(venta({ envio: null, coordinacion: null }));
    fireEvent.change(screen.getByLabelText('Costo del Yango, en Bs'), { target: { value: '18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar a Diego para que lo apruebe' }));
    await vi.waitFor(() => expect(titulo()).toBe('Esperando que Diego elija el horario'));
    expect(screen.getByRole('alert').textContent).toBe('Ya pasó la hora para cargar el costo.');
  });

  it('“Ya lo pedí” está bloqueado hasta 15 minutos antes', async () => {
    await abrir(venta({ horario: enMinutos(30), envio: { estado: 'aprobado', costo: 18, aprobado_en: 'x' } }));
    expect((screen.getByRole('button', { name: 'Ya lo pedí' }) as HTMLButtonElement).disabled).toBe(true);
    expect(texto()).toContain('Elegí que pague quien recibe.');
  });

  it('si paga quien vende, cambian los textos y no hay costo', async () => {
    const horario = enMinutos(10);
    const base = venta({ horario, envio: { estado: 'aprobado', paga: 'vendedor' } });
    await abrir({ ...base, coordinacion: { ...base.coordinacion!, paga_envio: 'vendedor' } });
    expect(texto()).toContain('Le pagás al repartidor cuando retira');
    expect(texto()).not.toContain('pague quien recibe');
    fireEvent.click(screen.getByRole('button', { name: 'Ya lo pedí' }));
    await vi.waitFor(() => expect(llamar).toHaveBeenCalledWith('informar_envio_pedido', { p_envio_id: 'e1' }));
  });

  it('marca entregado sin foto y pregunta quién faltó', async () => {
    await abrir(venta({ horario: enMinutos(-5), envio: { estado: 'pedido', costo: 18 } }));
    expect(texto()).toContain('Recordale que le cobra Bs 18 a Diego.');
    expect(document.querySelector('input[type="file"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'No se pudo entregar' }));
    expect(texto()).toContain('Quien faltó paga el próximo viaje.');
    fireEvent.click(screen.getByRole('button', { name: 'Avisar' }));
    expect(llamar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Faltó Diego'));
    fireEvent.click(screen.getByRole('button', { name: 'Avisar' }));
    await vi.waitFor(() => expect(llamar).toHaveBeenCalledWith('informar_envio_fallido', { p_orden_id: 'o1', p_falto: 'comprador' }));
  });

  it('entregado no promete la plata por tiempo', async () => {
    const entrega = { registrada_en: enMinutos(-5), libera_en: enMinutos(1435) };
    await abrir(venta({ entrega, orden: { estado: 'entregado', live: false } }));
    expect(titulo()).toBe('Le preguntamos a Diego si le llegó');
    expect(texto()).toContain('Cuando diga que sí, se ordena tu pago.');
    expect(texto()).toContain('Si no responde en 24 horas, lo revisa Remata.');
    expect(texto()).toContain('Bs 270');
    expect(texto()).not.toContain('se libera');
  });

  it('cambia el horario entre los disponibles', async () => {
    const nuevo = enMinutos(3000);
    llamar.mockImplementation(async (funcion: string) => ({ ok: true, data: funcion === 'horarios_disponibles' ? { horarios: [nuevo] } : {} }));
    await abrir(venta({ horario: enMinutos(600), envio: null }));
    expect(titulo()).toBe('Entrega agendada');
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar horario' }));
    fireEvent.click(await screen.findByRole('radio'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar horario nuevo' }));
    await vi.waitFor(() => expect(llamar).toHaveBeenCalledWith('cambiar_horario', { p_orden_id: 'o1', p_horario: nuevo }));
  });

  it('copiar la dirección avisa si el portapapeles falla', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    await abrir(venta());
    fireEvent.click(screen.getByRole('button', { name: 'Copiar dirección' }));
    expect(await screen.findByText(/No pudimos copiar/)).toBeTruthy();
  });

  it('una propuesta del flujo anterior se sigue respondiendo con el panel de siempre', async () => {
    const base = venta({ envio: null, cobro: null, orden: { estado: 'coordinando', live: false } });
    await abrir({ ...base, coordinacion: { ...base.coordinacion!, confirmado_vendedor_en: null, paga_envio: null } });
    expect(await screen.findByText('panel anterior')).toBeTruthy();
  });
});
