import { z } from 'zod';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import type { FuenteEstudio, Live, ProductoCatalogo } from './types';

export type Eleccion = { productoId: string; precio: string };
export type Salida = { ok: true; liveId: string } | { ok: false; error: string };

const tituloSchema = z.string().trim().min(1).max(80);
const precioSchema = z.coerce.number().finite().min(1).max(9_999_999_999.99);

export function errorDePrecio(precio: string, pujaMasAlta: number | null): string | null {
  const valor = precioSchema.safeParse(precio);
  if (!valor.success) return 'ingresá un precio de al menos Bs 1.';
  if (pujaMasAlta !== null && valor.data <= pujaMasAlta) {
    return `el precio tiene que superar la puja más alta (${formatPrecioCentavos(pujaMasAlta)}).`;
  }
  return null;
}

/** Deja el live creado y con sus productos, listo para conectar el video. Repetirlo retoma. */
export async function prepararLive(
  fuente: FuenteEstudio,
  { live, titulo, elegidos, catalogo }: { live: Live | null; titulo: string; elegidos: Eleccion[]; catalogo: ProductoCatalogo[] },
): Promise<Salida> {
  const nombre = (id: string) =>
    live?.productos.find((p) => p.productoId === id)?.titulo ?? catalogo.find((p) => p.id === id)?.titulo ?? 'Producto';

  if (!live && !tituloSchema.safeParse(titulo).success) {
    return { ok: false, error: 'Poné un título de 1 a 80 caracteres.' };
  }
  // Todo se valida antes de crear: un live a medias cuenta contra el límite diario.
  for (const { productoId, precio } of elegidos) {
    const puja =
      live?.productos.find((p) => p.productoId === productoId)?.pujaMasAlta ??
      catalogo.find((p) => p.id === productoId)?.pujaMasAlta ??
      null;
    const error = errorDePrecio(precio, puja);
    if (error) return { ok: false, error: `${nombre(productoId)}: ${error}` };
  }

  let liveId = live?.id;
  if (!liveId) {
    const creado = await fuente.crearLive(titulo.trim());
    if (!creado.ok) return { ok: false, error: creado.error };
    liveId = creado.id;
    if (!liveId) return { ok: false, error: 'No pudimos crear el live. Intentá de nuevo.' };
  }

  for (const { productoId, precio } of elegidos) {
    const actual = live?.productos.find((p) => p.productoId === productoId);
    if (actual && actual.precio === Number(precio)) continue;
    const salida = actual
      ? await fuente.actualizarPrecio(actual.id, Number(precio))
      : await fuente.agregarProducto(liveId, productoId, Number(precio));
    // PRODUCTO_REPETIDO: quedó de un intento anterior.
    if (!salida.ok && salida.codigo !== 'PRODUCTO_REPETIDO') {
      return { ok: false, error: `${nombre(productoId)}: ${salida.error}` };
    }
  }

  let armado = await fuente.obtener(liveId);
  // Lo que quedó de un intento anterior puede tener otro precio que el de ahora.
  for (const { productoId, precio } of elegidos) {
    const puesto = armado?.productos.find((p) => p.productoId === productoId && p.estado === 'disponible');
    if (!puesto || puesto.precio === Number(precio)) continue;
    const salida = await fuente.actualizarPrecio(puesto.id, Number(precio));
    if (!salida.ok) return { ok: false, error: `${nombre(productoId)}: ${salida.error}` };
    armado = await fuente.obtener(liveId);
  }
  const primero = armado?.productos.find((p) => p.estado === 'disponible');
  if (armado && !armado.productoMostradoId && primero) {
    const salida = await fuente.mostrar(liveId, primero.id);
    if (!salida.ok) return { ok: false, error: salida.error };
  }
  return { ok: true, liveId };
}
