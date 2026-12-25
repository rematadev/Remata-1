import { describe, expect, it, vi } from 'vitest';
import { crearFuenteEstudioMock } from './fuente-mock';
import { prepararLive } from './salir';

function fuenteNueva() {
  const datos = new Map<string, string>();
  return crearFuenteEstudioMock({
    almacen: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v) },
    demoraMs: 0,
  });
}

describe('prepararLive', () => {
  it('valida todos los precios antes de crear el live', async () => {
    const fuente = fuenteNueva();
    const crear = vi.spyOn(fuente, 'crearLive');
    const catalogo = await fuente.catalogo();
    const elegidos = [{ productoId: catalogo[0].id, precio: '650' }, { productoId: catalogo[1].id, precio: '0' }];
    const salida = await prepararLive(fuente, { live: null, titulo: 'Muebles', elegidos, catalogo });
    expect(salida).toMatchObject({ ok: false, error: expect.stringContaining(catalogo[1].titulo) });
    expect(crear).not.toHaveBeenCalled();
  });

  it('prepara los productos y recién al iniciar muestra el primero', async () => {
    const fuente = fuenteNueva();
    const catalogo = await fuente.catalogo();
    const elegidos = [{ productoId: catalogo[0].id, precio: '650' }];
    const salida = await prepararLive(fuente, { live: null, titulo: ' Muebles ', elegidos, catalogo });
    const live = await fuente.obtener(salida.ok ? salida.liveId : '');
    expect(live).toMatchObject({ titulo: 'Muebles', productos: [{ productoId: catalogo[0].id, precio: 650 }] });
    expect(live!.productoMostradoId).toBeNull();
    await fuente.iniciar(live!.id);
    expect((await fuente.obtener(live!.id))?.productoMostradoId).toBe(live!.productos[0].id);
  });

  it('un producto que quedó de un intento anterior toma el precio de ahora', async () => {
    const fuente = fuenteNueva();
    const catalogo = await fuente.catalogo();
    const creado = await fuente.crearLive('Muebles');
    const liveId = creado.ok ? creado.id! : '';
    const desactualizado = await fuente.obtener(liveId);
    await fuente.agregarProducto(liveId, catalogo[0].id, 650);
    const elegidos = [{ productoId: catalogo[0].id, precio: '700' }];
    expect(await prepararLive(fuente, { live: desactualizado, titulo: '', elegidos, catalogo })).toEqual({ ok: true, liveId });
    expect((await fuente.obtener(liveId))!.productos[0].precio).toBe(700);
  });
});
