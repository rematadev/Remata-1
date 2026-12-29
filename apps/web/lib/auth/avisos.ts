import type { Route } from 'next';

// La URL solo lleva la clave: nunca se muestra texto que venga de ella.
const AVISOS = {
  'acceso-creado': 'Listo, ya podés entrar con tu usuario y contraseña.',
  'usuario-tomado': 'Otra persona acaba de tomar ese usuario. Pedí un código nuevo para elegir otro.',
  'usuario-pendiente': 'No pudimos guardar tu usuario. Pedí un código nuevo para terminar. Si ya creaste tu acceso, entrá con tu usuario y contraseña.',
} as const;

export function conAviso(ruta: string, aviso: keyof typeof AVISOS) {
  return `${ruta}${ruta.includes('?') ? '&' : '?'}aviso=${aviso}` as Route;
}

export function textoAviso(clave: unknown) {
  return typeof clave === 'string' && Object.hasOwn(AVISOS, clave) ? AVISOS[clave as keyof typeof AVISOS] : null;
}
