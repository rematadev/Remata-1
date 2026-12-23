export type PrepararCanalResult =
  | { ok: true; ingestEndpoint: string; streamKey: string }
  | { ok: false; error: string };

export type FinalizarLiveResult =
  /** canalPendiente: el live finalizó, pero falta detener o eliminar el canal (reintentable). */
  | { ok: true; canalPendiente: boolean }
  | { ok: false; error: string };
