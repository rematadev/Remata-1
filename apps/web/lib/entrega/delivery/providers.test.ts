import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDeliveryProvider } from './index';
import { MockDeliveryProvider } from './mock-provider';
import { YangoDeliveryProvider } from './yango-provider';
import type { SolicitudEnvio } from './types';

const SOLICITUD: SolicitudEnvio = {
  ordenId: 'ord-1',
  origen: { vendedorId: 'vend-1' },
  destino: { direccion: 'Av. Banzer 123' },
  horario: '2026-12-06T15:00:00.000Z',
};

const NO_CONFIGURADO = { ok: false, error: 'Yango no está configurado.' };
const NO_DISPONIBLE = { ok: false, error: 'La integración con Yango todavía no está disponible.' };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MockDeliveryProvider', () => {
  it('solicita y luego consulta el mismo envío', async () => {
    const provider = new MockDeliveryProvider();
    expect(provider.nombre).toBe('mock');
    expect(await provider.solicitarEnvio(SOLICITUD)).toEqual({
      ok: true,
      envioId: 'mock-ord-1',
      estado: 'solicitado',
    });
    expect(await provider.consultarEnvio('mock-ord-1')).toEqual({
      ok: true,
      envioId: 'mock-ord-1',
      estado: 'solicitado',
    });
  });

  it('consultar un envío desconocido falla', async () => {
    const provider = new MockDeliveryProvider();
    expect(await provider.consultarEnvio('mock-nada')).toEqual({
      ok: false,
      error: 'No se encontró el envío.',
    });
  });
});

describe('YangoDeliveryProvider', () => {
  it.each([
    { nombre: 'sin config', config: {} },
    { nombre: 'sin apiKey', config: { apiUrl: 'https://yango.example' } },
    { nombre: 'sin apiUrl', config: { apiKey: 'k' } },
    { nombre: 'vacíos', config: { apiUrl: '', apiKey: '' } },
  ])('$nombre → no configurado, sin red', async ({ config }) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const provider = new YangoDeliveryProvider(config);
    expect(provider.nombre).toBe('yango');
    expect(await provider.solicitarEnvio(SOLICITUD)).toEqual(NO_CONFIGURADO);
    expect(await provider.consultarEnvio('x')).toEqual(NO_CONFIGURADO);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('configurado → todavía no disponible, sin red', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const provider = new YangoDeliveryProvider({ apiUrl: 'https://yango.example', apiKey: 'k' });
    expect(await provider.solicitarEnvio(SOLICITUD)).toEqual(NO_DISPONIBLE);
    expect(await provider.consultarEnvio('x')).toEqual(NO_DISPONIBLE);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('getDeliveryProvider', () => {
  it('por defecto usa mock', () => {
    expect(getDeliveryProvider({})).toBeInstanceOf(MockDeliveryProvider);
  });

  it('DELIVERY_PROVIDER=mock', () => {
    expect(getDeliveryProvider({ DELIVERY_PROVIDER: 'mock' })).toBeInstanceOf(MockDeliveryProvider);
  });

  it('DELIVERY_PROVIDER=yango lee la config de Yango', async () => {
    const provider = getDeliveryProvider({
      DELIVERY_PROVIDER: 'yango',
      YANGO_API_URL: 'https://yango.example',
      YANGO_API_KEY: 'k',
    });
    expect(provider).toBeInstanceOf(YangoDeliveryProvider);
    expect(await provider.solicitarEnvio(SOLICITUD)).toEqual(NO_DISPONIBLE);
  });

  it('DELIVERY_PROVIDER=yango sin config → no configurado', async () => {
    const provider = getDeliveryProvider({ DELIVERY_PROVIDER: 'yango' });
    expect(provider).toBeInstanceOf(YangoDeliveryProvider);
    expect(await provider.solicitarEnvio(SOLICITUD)).toEqual(NO_CONFIGURADO);
  });

  it('valor desconocido lanza un error claro', () => {
    expect(() => getDeliveryProvider({ DELIVERY_PROVIDER: 'dhl' })).toThrow(
      'Unknown DELIVERY_PROVIDER "dhl". Expected "mock" or "yango".',
    );
  });
});
