import { z } from 'zod';
import type { CondicionProducto } from '@/lib/supabase/types';
import {
  CATEGORIA_IDS,
  SUBCATEGORIA_IDS,
  esSubcategoriaDe,
} from '@/lib/categorias/catalogo';

const CONDICIONES_VALIDAS: CondicionProducto[] = [
  'nuevo_con_etiqueta',
  'nuevo_sin_etiqueta',
  'como_nuevo',
  'buen_estado',
  'aceptable',
  'para_reparar',
];

const DURACIONES_SUBASTA = [
  '1h',
  '3h',
  '6h',
  '12h',
  '1d',
  '3d',
  '7d',
] as const;

export type DuracionSubasta = typeof DURACIONES_SUBASTA[number];

/** Mapea duración corta a milisegundos */
export function duracionAMs(duracion: DuracionSubasta): number {
  const mapa: Record<DuracionSubasta, number> = {
    '1h': 1 * 60 * 60 * 1000,
    '3h': 3 * 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '12h': 12 * 60 * 60 * 1000,
    '1d': 24 * 60 * 60 * 1000,
    '3d': 3 * 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
  };
  return mapa[duracion];
}

export const publicarProductoSchema = z
  .object({
    titulo: z
      .string()
      .trim()
      .min(5, 'El título necesita al menos 5 caracteres.')
      .max(120, 'El título no puede pasar de 120 caracteres.'),
    descripcion: z
      .string()
      .trim()
      .min(10, 'Describí el producto en al menos 10 caracteres.')
      .max(2000, 'La descripción no puede pasar de 2000 caracteres.'),
    categoriaId: z.enum(CATEGORIA_IDS, {
      errorMap: () => ({ message: 'Elegí una categoría.' }),
    }),
    subcategoriaId: z.enum(SUBCATEGORIA_IDS, {
      errorMap: () => ({ message: 'Elegí una subcategoría.' }),
    }),
    condicion: z.enum(CONDICIONES_VALIDAS as unknown as [string, ...string[]], {
      errorMap: () => ({ message: 'Elegí la condición del producto.' }),
    }),
    precioBase: z
      .number({ coerce: true, invalid_type_error: 'Ingresá un precio válido.' })
      .min(1, 'El precio base debe ser al menos Bs 1.')
      .max(999999, 'El precio no puede superar Bs 999.999.'),
    incrementoMinimo: z
      .number({ coerce: true, invalid_type_error: 'Ingresá un incremento válido.' })
      .min(10, 'El incremento mínimo es Bs 10.')
      .max(10000, 'El incremento no puede superar Bs 10.000.')
      // Debajo de Bs 10 ya aplica el mensaje de mínimo; no sumar un segundo error.
      .refine(
        (valor) => valor < 10 || valor % 10 === 0,
        'El incremento tiene que ser múltiplo de Bs 10.',
      ),
    duracion: z.enum(DURACIONES_SUBASTA as unknown as [string, ...string[]], {
      errorMap: () => ({ message: 'Elegí la duración de la subasta.' }),
    }),
  })
  .superRefine((datos, ctx) => {
    if (!esSubcategoriaDe(datos.categoriaId, datos.subcategoriaId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subcategoriaId'],
        message: 'La subcategoría no corresponde a la categoría elegida.',
      });
    }
  });

export type PublicarProductoInput = z.infer<typeof publicarProductoSchema>;

export { CONDICIONES_VALIDAS, DURACIONES_SUBASTA };

export const MAX_FOTOS = 6;

export const fotosSchema = z
	.array(z.string())
	.min(1, "Agregá al menos una foto.")
	.max(MAX_FOTOS, `Podés subir hasta ${MAX_FOTOS} fotos.`);
