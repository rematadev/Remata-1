export const LIMITE_MS = 10_000;

/** La promesa original sigue viva: solo se deja de esperarla. */
export function conLimite<T>(promesa: Promise<T>, ms = LIMITE_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const reloj = setTimeout(() => reject(new Error('Tiempo de espera agotado.')), ms);
    promesa.then(resolve, reject).finally(() => clearTimeout(reloj));
  });
}
