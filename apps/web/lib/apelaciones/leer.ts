import { z } from 'zod';
import { leer } from '@/lib/avisos-remata/leer';

const mia = z.object({
  ok: z.literal(true),
  decision_id: z.number().nullable(),
  accion: z.string().nullable(),
  motivo: z.string().nullable(),
  puede_apelar: z.boolean(),
  correo: z.string().nullish(),
  apelacion: z.object({
    estado: z.string(), texto: z.string(), correo: z.string().nullish(), fotos: z.array(z.string()), creado_en: z.string(),
    respuesta: z.string().nullable(), respondida_en: z.string().nullable(),
  }).nullable(),
});
export type MiApelacion = z.infer<typeof mia>;

/** Null: no se pudo leer, que no es «no apeló». */
export const leerMiApelacion = (cliente: object) => leer(cliente, 'mi_apelacion', mia);
