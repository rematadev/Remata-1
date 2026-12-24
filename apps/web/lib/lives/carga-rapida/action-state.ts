export type CrearProductoLiveResult =
  | { ok: true; productoId: string; liveProductoId: string }
  /** codigo: el de crear_producto_live, o ERROR si falló algo interno. */
  | { ok: false; codigo: string; error: string };

export type LimpiarFotosResult = { ok: true; borradas: number } | { ok: false };
