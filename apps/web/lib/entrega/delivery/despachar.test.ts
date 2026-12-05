import { describe, expect, it, vi } from 'vitest';
import type { EstadoOrden } from '@/lib/subastas/types';
import type { CoordinacionEntrega } from '../types';
import { despacharEnvio, puedeDespachar, type OrdenDespacho } from './despachar';
import type { DeliveryProvider, ResultadoEnvio, SolicitudEnvio } from './types';

function coordinacion(parcial: Partial<CoordinacionEntrega> = {}): CoordinacionEntrega {
  return {
    ordenId: 'ord-1',
    modalidad: 'delivery',
    direccion: 'Av. Banzer 123',
    horario: '2026-12-06T15:00:00.000Z',
    propuestoPor: 'comp-1',
    confirmadoCompradorEn: '2026-12-05T12:00:00.000Z',
    confirmadoVendedorEn: '2026-12-05T13:00:00.000Z',
    revision: 2,
    ...parcial,
  };
}

function orden(parcial: Partial<OrdenDespacho> = {}): OrdenDespacho {
  return {
    id: 'ord-1',
    vendedorId: 'vend-1',
    estado: 'pago_confirmado',
    ...parcial,
  };
}

function providerEspia() {
  const resultado: ResultadoEnvio = { ok: true, envioId: 'env-1', estado: 'solicitado' };
  const solicitarEnvio = vi.fn<(s: SolicitudEnvio) => Promise<ResultadoEnvio>>(async () => resultado);
  const provider: DeliveryProvider = {
    nombre: 'mock',
    solicitarEnvio,
    consultarEnvio: vi.fn(async () => ({ ok: false as const, error: 'no usado' })),
  };
  return { provider, solicitarEnvio, resultado };
}

const ESTADOS_NO_DESPACHABLES: EstadoOrden[] = [
  'pendiente_coordinacion',
  'coordinando',
  'pago_pendiente',
  'en_camino',
  'entregado',
  'completada',
  'cancelada',
];

const MOTIVO_PAGO = 'El envío solo se puede solicitar con el pago confirmado.';

describe('puedeDespachar / despacharEnvio guard', () => {
  const casos: { nombre: string; orden: OrdenDespacho; coordinacion: CoordinacionEntrega | null; motivo: string }[] = [
    {
      nombre: 'sin coordinación',
      orden: orden(),
      coordinacion: null,
      motivo: 'La orden todavía no tiene una entrega coordinada.',
    },
    {
      nombre: 'modalidad pickup',
      orden: orden(),
      coordinacion: coordinacion({ modalidad: 'pickup', direccion: null }),
      motivo: 'La entrega es por pickup; no se solicita envío.',
    },
    {
      nombre: 'falta confirmación del comprador',
      orden: orden(),
      coordinacion: coordinacion({ confirmadoCompradorEn: null }),
      motivo: 'Falta que el comprador confirme el horario de entrega.',
    },
    {
      nombre: 'falta confirmación del vendedor',
      orden: orden(),
      coordinacion: coordinacion({ confirmadoVendedorEn: null }),
      motivo: 'Falta que el vendedor confirme el horario de entrega.',
    },
    {
      nombre: 'delivery sin dirección',
      orden: orden(),
      coordinacion: coordinacion({ direccion: '   ' }),
      motivo: 'La entrega no tiene dirección de destino.',
    },
    ...ESTADOS_NO_DESPACHABLES.map((estado) => ({
      nombre: `estado ${estado}`,
      orden: orden({ estado }),
      coordinacion: coordinacion(),
      motivo: MOTIVO_PAGO,
    })),
  ];

  it.each(casos)('$nombre → rechaza sin llamar al proveedor', async (caso) => {
    expect(puedeDespachar({ estadoOrden: caso.orden.estado, coordinacion: caso.coordinacion })).toEqual({
      ok: false,
      motivo: caso.motivo,
    });

    const { provider, solicitarEnvio } = providerEspia();
    const resultado = await despacharEnvio({ orden: caso.orden, coordinacion: caso.coordinacion, provider });
    expect(resultado).toEqual({ ok: false, error: caso.motivo });
    expect(solicitarEnvio).not.toHaveBeenCalled();
  });

  it('pago confirmado y doble confirmación → ok', () => {
    expect(puedeDespachar({ estadoOrden: 'pago_confirmado', coordinacion: coordinacion() })).toEqual({ ok: true });
  });
});

describe('despacharEnvio happy path', () => {
  it('llama al proveedor con la solicitud exacta y devuelve su resultado', async () => {
    const { provider, solicitarEnvio, resultado } = providerEspia();
    const r = await despacharEnvio({
      orden: orden({
        direccionRetiro: 'Calle Sucre 45',
        telefonoComprador: '+59170000001',
        telefonoVendedor: '+59170000002',
      }),
      coordinacion: coordinacion(),
      provider,
    });
    expect(r).toEqual(resultado);
    expect(solicitarEnvio).toHaveBeenCalledTimes(1);
    expect(solicitarEnvio).toHaveBeenCalledWith({
      ordenId: 'ord-1',
      origen: { vendedorId: 'vend-1', direccion: 'Calle Sucre 45' },
      destino: { direccion: 'Av. Banzer 123' },
      horario: '2026-12-06T15:00:00.000Z',
      telefonoComprador: '+59170000001',
      telefonoVendedor: '+59170000002',
    } satisfies SolicitudEnvio);
  });

  it('sin datos opcionales no los inventa', async () => {
    const { provider, solicitarEnvio } = providerEspia();
    await despacharEnvio({ orden: orden(), coordinacion: coordinacion(), provider });
    expect(solicitarEnvio).toHaveBeenCalledWith({
      ordenId: 'ord-1',
      origen: { vendedorId: 'vend-1' },
      destino: { direccion: 'Av. Banzer 123' },
      horario: '2026-12-06T15:00:00.000Z',
    });
  });
});
