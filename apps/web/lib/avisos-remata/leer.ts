import { z } from 'zod';

const situacion = z.object({
  ok: z.literal(true),
  cuenta: z.object({
    estado: z.string(),
    accion: z.string().nullable(),
    motivo: z.string().nullable(),
    desde: z.string().nullable(),
  }),
  equipo: z
    .object({ niveles: z.array(z.string()), accion: z.string().nullable(), motivo: z.string().nullable(), desde: z.string().nullable() })
    .nullable(),
});

const aviso = z.object({
  id: z.number(),
  accion: z.string(),
  objetivo_tipo: z.string(),
  objetivo_id: z.string(),
  titulo: z.string().nullable(),
  detalle: z.string().nullable(),
  live_id: z.string().nullable(),
  producto_id: z.string().nullish(),
  motivo: z.string(),
  creado_en: z.string(),
  vigente: z.boolean(),
  // Solo en publicacion_corregida.
  antes: z.record(z.string()).nullish(),
  despues: z.record(z.string()).nullish(),
  fotos_quitadas: z.number().nullish(),
});
const avisos = z.object({ ok: z.literal(true), avisos: z.array(aviso) });

export type Situacion = Omit<z.infer<typeof situacion>, 'ok'>;
export type AvisoRemata = z.infer<typeof aviso>;

type Consulta = { rpc(nombre: string, args: object): PromiseLike<{ data: unknown; error: unknown }> };

// Nunca lanza: un aviso que no se puede leer no rompe la página que lo muestra.
export async function leer<T>(cliente: object, nombre: string, forma: z.ZodType<T>): Promise<T | null> {
  try {
    const { data, error } = await (cliente as Consulta).rpc(nombre, {});
    const salida = error ? null : forma.safeParse(data);
    if (salida?.success) return salida.data;
    console.error(`avisos de Remata: ${nombre} no respondió lo esperado`);
  } catch (error) {
    console.error(`avisos de Remata: falló ${nombre}`, error instanceof Error ? error.name : error);
  }
  return null;
}

export async function leerSituacion(cliente: object): Promise<Situacion | null> {
  const salida = await leer(cliente, 'mi_situacion_remata', situacion);
  return salida && { cuenta: salida.cuenta, equipo: salida.equipo };
}

export async function leerAvisos(cliente: object): Promise<AvisoRemata[] | null> {
  return (await leer(cliente, 'mis_avisos_remata', avisos))?.avisos ?? null;
}
