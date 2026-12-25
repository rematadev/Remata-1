import type { CondicionProducto } from '@/lib/supabase/types';
import { cargaRapidaSchema, descripcionLive } from './schema';

export type Campo = 'foto' | 'titulo' | 'descripcion' | 'precio' | 'condicion';
export type Errores = Partial<Record<Campo, string>>;
export type DatosProducto = { titulo: string; descripcion?: string; precio: number; condicion: CondicionProducto };

const campos = cargaRapidaSchema.pick({ titulo: true, descripcion: true, precio: true, condicion: true });
const conDescripcion = campos.extend({ descripcion: descripcionLive });

// Con punto o coma decimal. "1.500" se rechaza: acá el punto suele separar miles.
const aNumero = (texto: string) => (/^\s*\d+([.,]\d{1,2})?\s*$/.test(texto) ? Number(texto.trim().replace(',', '.')) : Number.NaN);

export function validarFormulario({ titulo, descripcion, precio, condicion, hayFoto, requiereDescripcion }: {
  titulo: string;
  descripcion?: string;
  precio: string;
  condicion: string;
  hayFoto: boolean;
  requiereDescripcion?: boolean;
}): { ok: true; datos: DatosProducto } | { ok: false; errores: Errores } {
  const salida = (requiereDescripcion ? conDescripcion : campos).safeParse({ titulo, descripcion, precio: aNumero(precio), condicion });
  const errores: Errores = hayFoto ? {} : { foto: 'Falta la foto del producto.' };
  if (!salida.success) {
    for (const { path, message } of salida.error.issues) errores[path[0] as Campo] ??= message;
  }
  return salida.success && hayFoto ? { ok: true, datos: salida.data } : { ok: false, errores };
}
