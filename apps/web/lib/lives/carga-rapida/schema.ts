import { z } from 'zod';
import type { CondicionProducto } from '@/lib/supabase/types';

const DATOS = 'Revisá los datos del producto.';
const TITULO = 'El título tiene que tener entre 5 y 120 caracteres.';
const PRECIO = 'Ingresá un precio válido, de al menos 1.';
const PRECIO_TOPE = 'El precio no puede superar Bs 999.999.';
// El mismo tope que el formulario de publicar.
const PRECIO_MAXIMO = 999_999;
const CONDICION = 'Elegí la condición del producto.';
export const DESCRIPCION_INVALIDA = 'La descripción tiene que tener entre 10 y 2000 caracteres.';
const textoDescripcion = z.string({ invalid_type_error: DESCRIPCION_INVALIDA }).trim();
const longitudDescripcion = (texto: string) => {
  const largo = Array.from(texto).length;
  return largo >= 10 && largo <= 2000 && !texto.includes('\0');
};
export const descripcionLive = textoDescripcion.refine(longitudDescripcion, DESCRIPCION_INVALIDA);
export const descripcionOpcionalLive = textoDescripcion
  .refine((texto) => !texto || longitudDescripcion(texto), DESCRIPCION_INVALIDA)
  .transform((texto) => texto || undefined)
  .optional();

const FOTO = 'Volvé a subir la foto.';

const CONDICIONES = ['nuevo_con_etiqueta', 'nuevo_sin_etiqueta', 'como_nuevo', 'buen_estado', 'aceptable', 'para_reparar'] as const satisfies readonly CondicionProducto[];
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

const id = z.string({ required_error: DATOS, invalid_type_error: DATOS }).uuid(DATOS);

export const cargaRapidaSchema = z.object({
  liveId: id,
  /** La pantalla lo genera una vez por formulario y lo repite al reintentar. */
  solicitudId: id,
  titulo: z
    .string({ required_error: TITULO, invalid_type_error: TITULO })
    .trim()
    // Por caracteres y no por unidades UTF-16, igual que char_length en la base.
    .refine((t) => { const largo = Array.from(t).length; return largo >= 5 && largo <= 120; }, TITULO)
    .refine((t) => !t.includes('\0'), 'El título tiene caracteres que no se pueden guardar. Escribilo de nuevo.'),
  descripcion: descripcionOpcionalLive,
  precio: z.number({ required_error: PRECIO, invalid_type_error: PRECIO }).min(1, PRECIO).max(PRECIO_MAXIMO, PRECIO_TOPE),
  condicion: z.enum(CONDICIONES, { errorMap: () => ({ message: CONDICION }) }),
  fotoRuta: z
    .string({ required_error: FOTO, invalid_type_error: FOTO })
    .regex(new RegExp(`^${UUID}/${UUID}\\.(jpg|png|webp)$`), FOTO),
}, { required_error: DATOS, invalid_type_error: DATOS });

export type CargaRapidaInput = z.input<typeof cargaRapidaSchema>;
