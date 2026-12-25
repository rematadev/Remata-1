import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { conservarConexion, ESPERA_CIERRE_MS } from './reconectar';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function conexion() {
  const cerrar = vi.fn(async () => 'ok');
  const connect = vi.fn();
  const estado = { canales: 0 };
  const c = { connect, disconnect: cerrar as () => Promise<unknown>, getChannels: () => Array(estado.canales) };
  conservarConexion(c);
  conservarConexion(c);
  return { c, cerrar, connect, estado };
}

it('no cierra el socket si la pantalla nueva abre un canal enseguida', async () => {
  const { c, cerrar, estado } = conexion();
  await c.disconnect();
  estado.canales = 1;
  await vi.advanceTimersByTimeAsync(ESPERA_CIERRE_MS);
  expect(cerrar).not.toHaveBeenCalled();
});

it('lo cierra una sola vez si nadie lo usa', async () => {
  const { c, cerrar, connect } = conexion();
  await c.disconnect();
  await c.disconnect();
  await vi.advanceTimersByTimeAsync(ESPERA_CIERRE_MS);
  expect(cerrar).toHaveBeenCalledTimes(1);
  expect(connect).not.toHaveBeenCalled();
});

it('vuelve a conectar si un canal se abrió durante el cierre', async () => {
  const { c, cerrar, connect, estado } = conexion();
  cerrar.mockImplementationOnce(async () => { estado.canales = 1; return 'ok'; });
  await c.disconnect();
  await vi.advanceTimersByTimeAsync(ESPERA_CIERRE_MS);
  expect(connect).toHaveBeenCalledTimes(1);
});
