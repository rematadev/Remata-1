export type Reloj = {
  ahora(): number;
  /** `servidorMs` es la hora del servidor; `idaYVueltaMs`, lo que tardó en llegar. */
  ajustar(servidorMs: number, idaYVueltaMs?: number): void;
};

// Avanza con el reloj monotónico: cambiar la hora del dispositivo no afecta la cuenta.
export function crearReloj({
  pared = () => Date.now(),
  monotonico = () => performance.now(),
}: { pared?: () => number; monotonico?: () => number } = {}): Reloj {
  let base = pared();
  let marca = monotonico();
  return {
    ahora: () => base + (monotonico() - marca),
    ajustar(servidorMs, idaYVueltaMs = 0) {
      base = servidorMs + idaYVueltaMs / 2;
      marca = monotonico();
    },
  };
}

export function formatoCuenta(ms: number) {
  const segundos = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
}
