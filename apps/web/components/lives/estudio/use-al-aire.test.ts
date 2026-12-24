import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAlAire } from './use-al-aire';

afterEach(() => vi.restoreAllMocks());

it('cortar y retomar no suma entradas al historial, y Atrás pregunta', () => {
  window.history.replaceState(null, '');
  const guardar = vi.spyOn(window.history, 'pushState');
  const salir = vi.fn();
  const { rerender, unmount } = renderHook(({ activo }) => useAlAire(activo, salir), { initialProps: { activo: true } });
  rerender({ activo: false });
  rerender({ activo: true });
  expect(guardar).toHaveBeenCalledTimes(1);
  window.history.replaceState(null, '');
  act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
  expect(salir).toHaveBeenCalledTimes(1);
  expect(guardar).toHaveBeenCalledTimes(2);
  unmount();
});
