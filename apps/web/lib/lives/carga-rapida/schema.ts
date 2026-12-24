import { z } from 'zod';
import type { CondicionProducto } from '@/lib/supabase/types';

const DATOS = 'Revisá los datos del producto.';
const TITULO = 'El título tiene que tener entre 5 y 120 caracteres.';
const PRECIO = 'Ingresá un precio válido, de al menos 1.';
const CONDICION = 'Elegí la condición del producto.';
const FOTO = 'Volvé a subir la foto.';

const CONDICIONES = ['nuevo_con_etiqueta', 'nuevo_sin_etiqueta', 'como_nuevo', 'buen_estado', 'aceptable', 'para_reparar'] as const satisfies readonly CondicionProducto[];
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

const id = z.string({ required_error: DATOS, invalid_type_error: DATOS }).uuid(DATOS);

export const cargaRapidaSchema = z.object({
  liveId: id,
  /** La pantalla lo genera una vez por formulario y lo repite al reintentar. */
  solicitudId: id,
  titulo: z.string({ required_error: TITULO, invalid_type_error: TITULO }).trim().min(5, TITULO).max(120, TITULO),
  precio: z.number({ required_error: PRECIO, invalid_type_error: PRECIO }).min(1, PRECIO).max(9999999999.99, PRECIO),
  condicion: z.enum(CONDICIONES, { errorMap: () => ({ message: CONDICION }) }),
  fotoRuta: z
    .string({ required_error: FOTO, invalid_type_error: FOTO })
    .regex(new RegExp(`^${UUID}/${UUID}\\.(jpg|png|webp)$`), FOTO),
}, { required_error: DATOS, invalid_type_error: DATOS });

export type CargaRapidaInput = z.input<typeof cargaRapidaSchema>;
