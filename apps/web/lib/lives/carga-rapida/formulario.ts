import type { CondicionProducto } from '@/lib/supabase/types';
import { cargaRapidaSchema } from './schema';

export type Campo = 'foto' | 'titulo' | 'precio' | 'condicion';
export type Errores = Partial<Record<Campo, string>>;
export type DatosProducto = { titulo: string; precio: number; condicion: CondicionProducto };

const campos = cargaRapidaSchema.pick({ titulo: true, precio: true, condicion: true });

// Con punto o coma decimal. "1.500" se rechaza: acá el punto suele separar miles.
const aNumero = (texto: string) => (/^\s*\d+([.,]\d{1,2})?\s*$/.test(texto) ? Number(texto.trim().replace(',', '.')) : Number.NaN);

export function validarFormulario({ titulo, precio, condicion, hayFoto }: {
  titulo: string;
  precio: string;
  condicion: string;
  hayFoto: boolean;
}): { ok: true; datos: DatosProducto } | { ok: false; errores: Errores } {
  const salida = campos.safeParse({ titulo, precio: aNumero(precio), condicion });
  const errores: Errores = hayFoto ? {} : { foto: 'Falta la foto del producto.' };
  if (!salida.success) {
    for (const { path, message } of salida.error.issues) errores[path[0] as Campo] ??= message;
  }
  return salida.success && hayFoto ? { ok: true, datos: salida.data } : { ok: false, errores };
}
