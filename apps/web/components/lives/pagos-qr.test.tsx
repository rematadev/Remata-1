import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AvisoReserva, FuenteAvisos } from '@/lib/lives/avisos-reservas';
import { crearFuenteEstudioMock } from '@/lib/lives/estudio/fuente-mock';
import type { FuenteEstudio, ReservaVendedor } from '@/lib/lives/estudio/types';
import { CASOS_INVITACION_MOCK, crearModeracionMock } from '@/lib/lives/moderadores/mock';
import { SIN_PERMISOS, type Permisos } from '@/lib/lives/moderadores/modelo';
import { AvisosReservas, type AccionAviso } from './avisos-reservas';
import { Estudio } from './estudio/estudio';
import { GestionModeradores, useGestionModeradores } from './moderadores/gestion';
import { PantallaModerador } from './moderadores/pantalla';

vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/lives/actions', () => ({ prepararCanalLive: vi.fn(), finalizarLive: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));
vi.mock('@/lib/lives/moderadores/mock', async (original) => {
  const modulo = await original<typeof import('@/lib/lives/moderadores/mock')>();
  return { ...modulo, crearModeracionMock: vi.fn(modulo.crearModeracionMock) };
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const reserva: ReservaVendedor = {
  id: 'r1', liveId: 'live-1', liveProductoId: 'lp', precio: 650, moneda: 'BOB',
  venceEn: new Date(Date.now() + 2 * 60_000).toISOString(), pagoReportadoEn: new Date().toISOString(), enSubasta: false,
  titulo: 'Sillón tapizado azul', foto: null, compradorNombre: 'Rodrigo G.',
};

describe('estudio', () => {
  async function montar(qr: boolean | null) {
    const fuente: FuenteEstudio = crearFuenteEstudioMock({ demoraMs: 0 });
    const consulta = vi.fn(async () => qr);
    fuente.pagosActivos = consulta;
    fuente.reservas = async () => [reserva];
    await act(async () => { render(<Estudio userId={null} ahoraServidor={Date.now()} fuente={fuente} />); });
    return { fuente, consulta };
  }

  it('con QR la reserva espera el pago y nadie puede confirmarlo', async () => {
    await montar(true);
    const panel = within(screen.getByRole('region', { name: /Por cobrar \(1\)/ }));
    expect(panel.getByText('Esperando el pago')).toBeVisible();
    expect(panel.getByText(/Quedan/)).toBeVisible();
    expect(panel.getByText('Se marca vendido solo cuando entra el pago.')).toBeVisible();
    expect(panel.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('button', { name: /Revisar|Confirmar/ })).toBeNull();
  });

  it.each([false, null])('con pagos_activos en %s queda el modo de hoy', async (qr) => {
    await montar(qr);
    expect(screen.getByRole('button', { name: 'Confirmar pago de Rodrigo G.' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Revisar/ })).toBeVisible();
    expect(screen.queryByText('Esperando el pago')).toBeNull();
  });

  it('si la consulta falló, vuelve a preguntar en la próxima relectura', async () => {
    vi.useFakeTimers();
    const { consulta } = await montar(null);
    consulta.mockResolvedValue(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(screen.queryByRole('button', { name: 'Confirmar pago de Rodrigo G.' })).toBeNull();
    expect(screen.getByText('Esperando el pago')).toBeVisible();
  });

  it('si el QR se activó con la pantalla abierta, explica y pasa a automático', async () => {
    const { fuente, consulta } = await montar(false);
    fuente.confirmarPago = async () => ({ ok: false, codigo: 'PAGO_AUTOMATICO', error: 'El pago se confirma solo cuando entra.' });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pago de Rodrigo G.' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /ya recibí/i }));
    consulta.mockResolvedValue(true);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar venta' })); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('El pago se confirma solo cuando entra.')).toBeVisible();
    expect(screen.getByText('Esperando el pago')).toBeVisible();
  });

  it('la fuente de muestra con QR no deja confirmar', async () => {
    const fuente = crearFuenteEstudioMock({ demoraMs: 0, conQr: true });
    expect(await fuente.pagosActivos()).toBe(true);
    expect(await fuente.confirmarPago('x')).toMatchObject({ ok: false, codigo: 'PAGO_AUTOMATICO' });
  });
});

const chat = { ...SIN_PERMISOS, puede_chat: true };
const vendido = { ...SIN_PERMISOS, puede_vendido: true };

async function moderar(permisos: Permisos, qr: boolean, preparar?: (f: ReturnType<typeof crearModeracionMock>) => void) {
  const moderador = crearModeracionMock();
  const entrada = await moderador.aceptar({ token: CASOS_INVITACION_MOCK.pendiente });
  if (!entrada.ok) throw Error(entrada.error);
  const id = entrada.live_id;
  const usuario = (await moderador.ayuda(id)).miembro!.usuario_id;
  await crearModeracionMock(true).gestionar(id, { tipo: 'permisos', usuario, permisos });
  moderador.pagosActivos = async () => qr;
  preparar?.(moderador);
  vi.mocked(crearModeracionMock).mockReturnValueOnce(moderador);
  await act(async () => { render(<PantallaModerador liveId={id} acceso="listo" userId={null} mock />); });
  return { id, moderador };
}

describe('moderador', () => {
  it('con QR no ve la sección de pagos ni el permiso de marcar vendido', async () => {
    await moderar({ ...chat, puede_vendido: true }, true);
    expect(screen.getByText('Tus permisos: Chat')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Pagos para confirmar' })).toBeNull();
    expect(screen.queryByText(/Marcar vendido/i)).toBeNull();
  });

  it('si su único permiso era marcar vendido, lo explica', async () => {
    await moderar(vendido, true);
    expect(screen.getByRole('heading', { name: 'Por ahora no tenés tareas' })).toBeVisible();
    expect(screen.getByText(/Las ventas se marcan solas cuando entra el pago/)).toBeVisible();
    expect(screen.queryByText(/Tus permisos/)).toBeNull();
  });

  it('sin QR sigue como hoy', async () => {
    await moderar(vendido, false);
    expect(screen.getByText('Tus permisos: Marcar vendido')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Pagos para confirmar' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Por ahora no tenés tareas' })).toBeNull();
  });

  it('PAGO_AUTOMATICO muestra su mensaje y saca la sección de pagos', async () => {
    let activos = false;
    await moderar(vendido, false, (f) => {
      f.pagosActivos = async () => activos;
      f.listaPagos = async () => ({ ok: true, pagos: [{ reserva_id: 'r1', live_producto_id: 'p1', titulo: 'Torta', foto: null,
        precio: 60, moneda: 'BOB', comprador_nombre: 'Ana P.', vendido: false, pago_reportado_en: null,
        vence_en: new Date(Date.now() + 600_000).toISOString() }] });
      f.confirmarPago = async () => { activos = true; return { ok: false, codigo: 'PAGO_AUTOMATICO', error: 'El pago se confirma solo cuando entra.' }; };
    });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Ver reservas/ })); });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar vendido Torta' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, marcar vendido' })); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('El pago se confirma solo cuando entra.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Pagos para confirmar' })).toBeNull();
  });
});

describe('permisos del vendedor', () => {
  async function gestionar(qr: boolean) {
    const moderador = crearModeracionMock();
    const entrada = await moderador.aceptar({ token: CASOS_INVITACION_MOCK.pendiente });
    if (!entrada.ok) throw Error(entrada.error);
    const id = entrada.live_id;
    const usuario = (await moderador.ayuda(id)).miembro!.usuario_id;
    const vendedor = crearModeracionMock(true);
    await vendedor.gestionar(id, { tipo: 'permisos', usuario, permisos: { ...chat, puede_vendido: true } });
    vendedor.pagosActivos = async () => qr;
    const envio = vi.spyOn(vendedor, 'gestionar');
    vi.mocked(crearModeracionMock).mockReturnValueOnce(vendedor);
    function Panel() {
      const gestion = useGestionModeradores(id, null, true);
      return <GestionModeradores gestion={gestion} userId={null} cerrar={() => {}} abridor={null} />;
    }
    await act(async () => { render(<Panel />); });
    return { envio, usuario };
  }

  it('con QR no ofrece marcar vendido y nunca lo manda', async () => {
    const { envio, usuario } = await gestionar(true);
    expect(screen.queryByRole('checkbox', { name: /Marcar vendido/ })).toBeNull();
    expect(screen.queryByText(/Marcar vendido/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar permisos/ }));
    const hoja = within(screen.getByRole('dialog', { name: 'Cambiar permisos' }));
    expect(hoja.queryByRole('checkbox', { name: /Marcar vendido/ })).toBeNull();
    expect(hoja.queryByText(/No se deshace/)).toBeNull();
    await act(async () => { fireEvent.click(hoja.getByRole('button', { name: 'Guardar permisos' })); });
    expect(envio).toHaveBeenCalledWith(expect.any(String), { tipo: 'permisos', nombre: expect.any(String), usuario, permisos: expect.objectContaining(chat) });
  });

  it('sin QR sigue ofreciendo marcar vendido', async () => {
    await gestionar(false);
    expect(screen.getByRole('checkbox', { name: /Marcar vendido/ })).toBeVisible();
    expect(screen.getByText('Chat · Marcar vendido')).toBeVisible();
  });
});

describe('aviso pago_qr', () => {
  const aviso = (id: string, tipo: AvisoReserva['tipo']): AvisoReserva =>
    ({ id, reserva_id: 'r1', tipo, titulo: 'Torta', comprador_nombre: 'Ana P.', precio: 60, moneda: 'BOB' });
  async function montar(columna: 'vendedor_id' | 'live_id', accion?: (a: AvisoReserva) => AccionAviso | null) {
    let filas: AvisoReserva[] = [];
    let avisar = () => {};
    const fuente: FuenteAvisos = { leer: async () => [...filas], suscribir: (fn) => { avisar = fn; return () => {}; } };
    render(<AvisosReservas columna={columna} id="x" comoConfirmar="Confirmalo." accion={accion} fuente={fuente} />);
    await act(async () => {});
    return (nuevo: AvisoReserva) => act(async () => { filas = [...filas, nuevo]; avisar(); });
  }

  it('reemplaza al de compra, vibra y al vendedor le asegura la plata', async () => {
    const vibrar = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrar });
    const llegar = await montar('vendedor_id');
    await llegar(aviso('a', 'compra'));
    await llegar(aviso('b', 'pago_qr'));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem')).toHaveTextContent(/^Ana P\. pagó Torta.*60.*· Quedó vendido\. Tu plata está asegurada\./);
    expect(vibrar).toHaveBeenCalledTimes(2);
  });

  it('quien modera no lee nada de la plata', async () => {
    const llegar = await montar('live_id');
    await llegar(aviso('a', 'pago_qr'));
    expect(screen.getByRole('listitem')).toHaveTextContent(/Quedó vendido\./);
    expect(screen.queryByText(/asegurada/)).toBeNull();
  });
});
