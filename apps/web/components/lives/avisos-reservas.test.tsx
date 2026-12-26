import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AvisoReserva, FuenteAvisos } from '@/lib/lives/avisos-reservas';
import { AvisosReservas, DURACION_MS, type AccionAviso } from './avisos-reservas';

const aviso = (id: string, tipo: AvisoReserva['tipo'], reserva = id): AvisoReserva => ({
  id, reserva_id: reserva, tipo, titulo: 'Torta', comprador_nombre: 'Ana P.', precio: 60, moneda: 'BOB',
});

function montar(iniciales: AvisoReserva[] = [], accion?: (a: AvisoReserva) => AccionAviso | null) {
  let filas = iniciales;
  let avisar = () => {};
  const fuente: FuenteAvisos = { leer: vi.fn(async () => [...filas]), suscribir: (fn) => { avisar = fn; return () => {}; } };
  render(<AvisosReservas columna="live_id" id="l1" comoConfirmar="Confirmalo." accion={accion} fuente={fuente} />);
  const llegar = (...nuevos: AvisoReserva[]) => act(async () => { filas = [...filas, ...nuevos]; avisar(); });
  return { fuente, llegar };
}
const carteles = () => screen.queryAllByRole('listitem').map((li) => li.textContent);

describe('AvisosReservas', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('no repite los viejos al entrar y muestra los tres avisos nuevos', async () => {
    const { llegar } = montar([aviso('v', 'compra')]);
    await act(async () => {});
    expect(carteles()).toEqual([]);
    await llegar(aviso('a', 'compra'), aviso('b', 'pago'), aviso('c', 'cancelacion'));
    expect(carteles()).toEqual([
      expect.stringMatching(/^Ana P\. compró Torta.*60.*Falta que pague\./),
      expect.stringMatching(/^Ana P\. avisó que pagó Torta.*60.*Confirmalo\./),
      expect.stringMatching(/^Ana P\. ya no quiere Torta.*60.*Se canceló la reserva\./),
    ]);
  });

  it('deja solo lo último de una misma compra', async () => {
    const { llegar } = montar();
    await act(async () => {});
    await llegar(aviso('a', 'compra', 'r1'));
    await llegar(aviso('b', 'pago', 'r1'));
    expect(carteles()).toEqual([expect.stringContaining('avisó que pagó')]);
    expect(screen.getByRole('status').textContent).toContain('avisó que pagó');
  });

  it('al venderse se va el cartel de esa compra y quedan los demás', async () => {
    const { llegar } = montar();
    await act(async () => {});
    await llegar(aviso('a', 'pago', 'r1'), aviso('b', 'compra', 'r2'));
    expect(carteles()).toHaveLength(2);
    await llegar(aviso('c', 'venta', 'r1'));
    expect(carteles()).toEqual([expect.stringContaining('compró Torta')]);
    await llegar(aviso('d', 'venta', 'r2'));
    expect(carteles()).toEqual([]);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('muestra tres a la vez y el resto espera su turno', async () => {
    const { llegar } = montar();
    await act(async () => {});
    await llegar(...['a', 'b', 'c', 'd'].map((id) => aviso(id, 'compra')));
    expect(carteles()).toHaveLength(3);
    act(() => { vi.advanceTimersByTime(DURACION_MS); });
    expect(carteles()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Cerrar aviso/ }));
    expect(carteles()).toHaveLength(0);
  });

  it('sin Realtime se entera al releer', async () => {
    const { fuente } = montar();
    await act(async () => {});
    vi.mocked(fuente.leer).mockResolvedValue([aviso('a', 'pago')]);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(carteles()).toHaveLength(1);
  });

  it('un corte no muestra nada y se recupera', async () => {
    const { fuente, llegar } = montar();
    await act(async () => {});
    vi.mocked(fuente.leer).mockRejectedValueOnce(Error('sin red'));
    await llegar(aviso('a', 'pago'));
    expect(carteles()).toHaveLength(0);
    await llegar();
    expect(carteles()).toHaveLength(1);
  });

  it('tocar el cartel lleva a su reserva y lo cierra; sin destino solo informa', async () => {
    const ir = vi.fn();
    const { llegar } = montar([], (a) => (a.tipo === 'pago' ? { texto: 'Registrar el pago', ir: () => ir(a.reserva_id) } : null));
    await act(async () => {});
    await llegar(aviso('a', 'compra', 'r1'), aviso('b', 'pago', 'r2'));
    expect(screen.queryByRole('button', { name: /^Ana P\. compró/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Ana P\. avisó que pagó.*Registrar el pago$/ }));
    expect(ir).toHaveBeenCalledExactlyOnceWith('r2');
    expect(carteles()).toHaveLength(1);
  });

  it('cerrar el cartel no lleva a ningún lado', async () => {
    const ir = vi.fn();
    const { llegar } = montar([], () => ({ texto: 'Registrar el pago', ir }));
    await act(async () => {});
    await llegar(aviso('a', 'pago'));
    fireEvent.click(screen.getByRole('button', { name: /^Cerrar aviso/ }));
    expect(ir).not.toHaveBeenCalled();
    expect(carteles()).toHaveLength(0);
  });

  it('con una ventana abierta va adentro, para que se pueda tocar, y sobrevive a que se cierre', async () => {
    const { llegar } = montar();
    await act(async () => {});
    const hoja = document.createElement('dialog');
    hoja.setAttribute('open', '');
    document.body.append(hoja);
    await llegar(aviso('a', 'pago'));
    expect(hoja.contains(screen.getByRole('listitem'))).toBe(true);
    await act(async () => { hoja.remove(); });
    expect(carteles()).toHaveLength(1);
  });
});
