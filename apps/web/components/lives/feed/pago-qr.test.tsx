import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteMock, type EscenarioPagos } from '@/lib/lives/feed/fuente-mock';
import type { CrearReproductor } from '@/lib/lives/feed/reproductor';
import { LivesFeed } from './lives-feed';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'canShare');
  Reflect.deleteProperty(navigator, 'share');
});
beforeEach(() => window.localStorage.clear());

type Fuente = ReturnType<typeof crearFuenteMock>;

function memoria() {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
}

function montar({ pagos = 'qr' as EscenarioPagos | 'no', preparar = (() => {}) as (f: Fuente) => void, almacen = memoria(), tiempo = { t: 1_000_000 } } = {}) {
  const reloj = { ahora: () => tiempo.t, ajustar: () => {} };
  const fuente = crearFuenteMock({ almacen, ahora: () => tiempo.t, confirmarEnMs: 60_000, pagos: pagos === 'no' ? undefined : pagos });
  const crearReproductor: CrearReproductor = () => ({ silenciar: () => {}, destruir: () => {} });
  preparar(fuente);
  render(
    <LivesFeed userId="yo" ahoraServidor={tiempo.t} fuente={fuente} reloj={reloj}
      crearReproductor={crearReproductor} sincronizarReloj={async () => {}} />,
  );
  return { fuente, tiempo, almacen };
}

const valeria = () => screen.findByRole('region', { name: 'Live de Valeria Rojas' });
const comprarSillon = async () =>
  fireEvent.click(within(await valeria()).getByRole('button', { name: 'Comprar Sillón tapizado azul' }));
const hoja = (nombre: string) => screen.findByRole('dialog', { name: nombre }, { timeout: 3000 });
const pagar = () => hoja('Pagá tu compra');
const qr = async () => within(await pagar()).findByRole('img', { name: 'Código QR para pagar' });
const tocar = async (nombre: string) => fireEvent.click(await screen.findByRole('button', { name: nombre }));
const cerrar = (d: HTMLElement) => fireEvent(d, new Event('cancel', { cancelable: true }));

describe('pagos apagados', () => {
  it('la hoja de pago es la de siempre y no se pide ningún QR', async () => {
    const { fuente } = montar({ pagos: 'no' });
    expect(fuente.pagos).toBeUndefined();
    await comprarSillon();
    const dialogo = await hoja('¡Es tuyo! Pagalo ahora');
    expect(within(dialogo).getByRole('button', { name: 'Ya pagué' })).toBeTruthy();
    expect(within(dialogo).queryByRole('img', { name: 'Código QR para pagar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Simular el pago (prueba)' })).toBeNull();
  });

  it('con proveedor pero inactivo tampoco cambia nada', async () => {
    let crear!: ReturnType<typeof vi.spyOn>;
    montar({ preparar: (f) => {
      vi.spyOn(f.pagos!, 'activos').mockResolvedValue(false);
      crear = vi.spyOn(f.pagos!, 'crear');
    } });
    await comprarSillon();
    await hoja('¡Es tuyo! Pagalo ahora');
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('pagar con QR en un live', () => {
  it('muestra el QR con monto, cuenta regresiva y textos, sin afirmar quién guarda la plata', async () => {
    const { tiempo } = montar();
    await comprarSillon();
    await qr();
    const dialogo = await pagar();
    expect(dialogo.textContent).toContain('Bs 650');
    expect(dialogo.textContent).toContain('Solo para esta compra, por Bs 650 exactos');
    expect(dialogo.textContent).toContain('Tu pago está protegido.');
    expect(dialogo.textContent).toContain('Cómo pagar desde este celular');
    expect(dialogo.textContent).toContain('Esperando tu pago. Esta pantalla se actualiza sola.');
    expect(dialogo.textContent).not.toMatch(/Yape|Yolo|lámpara/);
    const cuenta = within(dialogo).getByRole('timer');
    expect(cuenta.textContent).toBe('15:00');
    expect(cuenta.getAttribute('aria-live')).toBeNull();
    tiempo.t += 61_000;
    await waitFor(() => expect(cuenta.textContent).toBe('13:59'));
  });

  it('"Ya pagué" no reporta nada: muestra que se busca el pago y permite volver al QR', async () => {
    const { fuente } = montar();
    const reportar = vi.spyOn(fuente, 'reportarPago');
    await comprarSillon();
    await qr();
    await tocar('Ya pagué y no se actualiza');
    const buscando = await hoja('Estamos buscando tu pago');
    expect(buscando.textContent).toContain('No pagues de nuevo.');
    expect(within(buscando).getByRole('status').textContent).toBeTruthy();
    expect(reportar).not.toHaveBeenCalled();
    await tocar('Todavía no pagué: ver el QR');
    await qr();
  });

  it('pasa sola a "Pago recibido" cuando entra el pago', async () => {
    montar();
    await comprarSillon();
    await qr();
    await tocar('Simular el pago (prueba)');
    const pagado = await hoja('¡Es tuyo!');
    expect(pagado.textContent).toContain('Pago recibido');
    expect(pagado.textContent).toContain('Tus Bs 650 quedan retenidos.');
    expect(within(pagado).getByRole('link', { name: 'Elegir cómo recibirlo' }).getAttribute('href')).toBe('/mis-ordenes?tab=ganadas');
  });

  it('con otro proveedor no existe el botón de prueba', async () => {
    montar({ preparar: (f) => void vi.spyOn(f.pagos!, 'simulador').mockReturnValue(null) });
    await comprarSillon();
    await qr();
    expect(screen.queryByRole('button', { name: 'Simular el pago (prueba)' })).toBeNull();
  });

  it('reabrir desde los pagos pendientes vuelve al mismo QR y al mismo plazo', async () => {
    const { fuente, tiempo } = montar();
    await comprarSillon();
    const dibujo = (await qr()).innerHTML;
    cerrar(await pagar());
    tiempo.t += 60_000;
    fireEvent.click(within(await valeria()).getByRole('button', { name: /^Pagar Sillón/ }));
    expect((await qr()).innerHTML).toBe(dibujo);
    expect(within(await pagar()).getByRole('timer').textContent).toBe('14:00');
    expect(await fuente.pagos!.listar()).toHaveLength(1);
  });

  it('soltar pide confirmación, advierte si ya pagaste y cierra la hoja', async () => {
    const { fuente } = montar();
    await comprarSillon();
    await qr();
    await tocar('Ya no lo quiero');
    expect((await pagar()).textContent).toContain('Si ya pagaste, no lo sueltes');
    await tocar('Seguir con mi compra');
    await tocar('Ya no lo quiero');
    await tocar('Sí, soltarlo');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await fuente.pagos!.listar())[0]!.estado).toBe('anulado');
  });

  it('al llegar a cero dice que venció recién con la reserva cerrada, y permite buscar el pago', async () => {
    const { tiempo } = montar();
    await comprarSillon();
    await qr();
    tiempo.t += 900_001;
    const vencido = await hoja('Se terminó el tiempo para pagar');
    expect(vencido.textContent).toContain('El producto volvió a la venta y este QR ya no sirve.');
    expect(within(vencido).queryByRole('img', { name: 'Código QR para pagar' })).toBeNull();
    await tocar('Ya pagué: buscar mi pago');
    expect((await hoja('Estamos buscando tu pago')).textContent).not.toContain('sigue reservado');
    expect(screen.queryByRole('button', { name: 'Todavía no pagué: ver el QR' })).toBeNull();
  });

  it('si el pago ya entró, al llegar a cero nunca dice que venció', async () => {
    const { fuente, tiempo } = montar({ preparar: (f) => {
      vi.spyOn(f.pagos!, 'suscribir').mockReturnValue(() => {});
      vi.spyOn(f, 'suscribirReservas').mockReturnValue(() => {});
    } });
    await comprarSillon();
    await qr();
    const [pago] = await fuente.pagos!.listar();
    act(() => void fuente.simular.acreditar(pago!.id));
    tiempo.t += 900_001;
    await hoja('¡Es tuyo!');
    expect(screen.queryByText('Se terminó el tiempo para pagar')).toBeNull();
  });

  it('un pago tardío con el producto libre termina en venta', async () => {
    const { fuente, tiempo } = montar();
    await comprarSillon();
    await qr();
    const [pago] = await fuente.pagos!.listar();
    tiempo.t += 900_001;
    await hoja('Se terminó el tiempo para pagar');
    act(() => void fuente.simular.acreditar(pago!.id));
    await hoja('¡Es tuyo!');
  });

  it('un pago tardío sin producto se devuelve, con el monto', async () => {
    const { fuente, tiempo } = montar();
    await comprarSillon();
    await qr();
    const [pago] = await fuente.pagos!.listar();
    tiempo.t += 900_001;
    await hoja('Se terminó el tiempo para pagar');
    act(() => { fuente.simular.venderAOtro('sillon'); fuente.simular.acreditar(pago!.id); });
    const tarde = await hoja('Tu pago llegó tarde');
    expect(tarde.textContent).toContain('Devolución en camino');
    expect(tarde.textContent).toContain('Te devolvemos los Bs 650 completos.');
    expect(within(tarde).getByRole('link', { name: 'Ver mi devolución' }).getAttribute('href')).toBe('/mis-ordenes?tab=ganadas');
  });

  it('al volver a entrar avisa una vez que la plata se devuelve', async () => {
    const primera = montar();
    await comprarSillon();
    await qr();
    const [pago] = await primera.fuente.pagos!.listar();
    cerrar(await pagar());
    cleanup();
    primera.tiempo.t += 900_001;
    await primera.fuente.vencer();
    primera.fuente.simular.venderAOtro('sillon');
    primera.fuente.simular.acreditar(pago!.id);

    montar({ almacen: primera.almacen, tiempo: primera.tiempo });
    const tarde = await hoja('Tu pago llegó tarde');
    expect(tarde.textContent).toContain('Bs 650');
    // Sigue a la vista con los refrescos de la pantalla.
    await act(() => new Promise((ok) => setTimeout(ok, 1200)));
    expect(screen.getByRole('dialog', { name: 'Tu pago llegó tarde' })).toBeTruthy();
    cerrar(tarde);
    cleanup();
    montar({ almacen: primera.almacen, tiempo: primera.tiempo });
    await valeria();
    await act(() => new Promise((ok) => setTimeout(ok, 20)));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([['vence', 'Se terminó el tiempo para pagar'], ['tarde', 'Tu pago llegó tarde']] as const)(
    'el mock "%s" llega solo a su momento sin base',
    async (escenario, titulo) => {
      const { tiempo } = montar({ pagos: escenario });
      await comprarSillon();
      await qr();
      tiempo.t += 20_001;
      await waitFor(() => expect(screen.getByRole('dialog', { name: titulo })).toBeTruthy(), { timeout: 8000 });
    },
    15_000,
  );

  it('si no se puede crear el QR dice que sigue reservado y deja reintentar', async () => {
    montar({ pagos: 'falla' });
    await comprarSillon();
    const falla = await hoja('No pudimos crear tu QR');
    expect(falla.textContent).toContain('No se te cobró nada');
    expect(falla.textContent).toContain('sigue reservado para vos');
    expect(falla.textContent).not.toContain('volvió a la venta');
    await tocar('Intentar de nuevo');
    await qr();
  });

  it('dice que volvió a la venta solo si la reserva se cerró sin QR', async () => {
    const { tiempo } = montar({ preparar: (f) =>
      void vi.spyOn(f.pagos!, 'crear').mockResolvedValue({ ok: false, codigo: null, error: 'x' }) });
    await comprarSillon();
    await hoja('No pudimos crear tu QR');
    tiempo.t += 900_001;
    await waitFor(async () => expect((await hoja('No pudimos crear tu QR')).textContent).toContain('volvió a la venta'), { timeout: 3000 });
    expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).toBeNull();
  });

  it('"Guardar QR" descarga un PNG y "Enviar" comparte el archivo solo si el navegador puede', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {} } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,aG9sYQ==');
    const descargas: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      descargas.push(`${this.download} ${this.href.slice(0, 22)}`);
    });
    montar();
    await comprarSillon();
    await qr();
    expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull();
    await tocar('Guardar QR');
    expect(descargas).toEqual(['qr-remata-650.png data:image/png;base64,']);
    cleanup();

    const share = vi.fn<(datos: ShareData) => Promise<void>>(async () => {});
    Object.assign(navigator, { canShare: () => true, share });
    montar();
    await comprarSillon();
    await qr();
    await tocar('Enviar');
    expect(share.mock.calls[0]![0].files![0]!.type).toBe('image/png');
  });
});
