import { z } from 'zod';

export const MODALIDADES_ENTREGA = ['delivery', 'pickup'] as const;

const MENSAJE_MODALIDAD = 'Elegí delivery o pickup.';
const MENSAJE_DIRECCION = 'Ingresá la dirección de entrega.';
const MENSAJE_FECHA = 'Elegí una fecha y hora válidas.';
const MENSAJE_FUTURO = 'El horario tiene que ser en el futuro.';
const MAX_DIRECCION = 300;

const direccionSchema = z
  .string()
  .trim()
  .max(MAX_DIRECCION, `La dirección no puede pasar de ${MAX_DIRECCION} caracteres.`);

/**
 * Validación del servidor para proponer_entrega. La identidad y las reglas por
 * rol (primera propuesta del comprador, modalidad solo del comprador) las
 * aplica la RPC con auth.uid(); acá solo se valida la forma.
 */
export const proponerEntregaSchema = z
  .object({
    ordenId: z.string().uuid('Orden inválida.'),
    subastaId: z.string().min(1, 'Orden inválida.').optional(),
    modalidad: z.enum(MODALIDADES_ENTREGA, { errorMap: () => ({ message: MENSAJE_MODALIDAD }) }).optional(),
    direccion: direccionSchema.optional(),
    horario: z.string().datetime({ offset: true, message: MENSAJE_FECHA }),
  })
  .superRefine((valor, contexto) => {
    if (valor.modalidad === 'delivery' && !valor.direccion) {
      contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['direccion'], message: MENSAJE_DIRECCION });
    }
    if (Date.parse(valor.horario) <= Date.now()) {
      contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['horario'], message: MENSAJE_FUTURO });
    }
  });

export type ProponerEntregaInput = z.infer<typeof proponerEntregaSchema>;

export const confirmarEntregaSchema = z.object({
  ordenId: z.string().uuid('Orden inválida.'),
  subastaId: z.string().min(1, 'Orden inválida.').optional(),
  revision: z.coerce.number().int().positive('Propuesta inválida.'),
});

/** Valores del formulario: horario viene de un input datetime-local, siempre en hora de Bolivia. */
export type FormularioEntregaValores = {
  modalidad: '' | (typeof MODALIDADES_ENTREGA)[number];
  direccion: string;
  horario: string;
};

/** Schema del formulario en el cliente: el comprador elige modalidad, el vendedor solo horario. */
export function crearFormularioEntregaSchema(esComprador: boolean) {
  return z
    .object({
      modalidad: z.union([z.literal(''), z.enum(MODALIDADES_ENTREGA)]),
      direccion: direccionSchema,
      horario: z.string(),
    })
    .superRefine((valor, contexto) => {
      if (esComprador) {
        if (valor.modalidad === '') {
          contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['modalidad'], message: MENSAJE_MODALIDAD });
        } else if (valor.modalidad === 'delivery' && !valor.direccion) {
          contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['direccion'], message: MENSAJE_DIRECCION });
        }
      }

      const iso = horarioLocalAIso(valor.horario);
      const instante = iso ? Date.parse(iso) : Number.NaN;
      if (Number.isNaN(instante)) {
        contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['horario'], message: MENSAJE_FECHA });
      } else if (instante <= Date.now()) {
        contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['horario'], message: MENSAJE_FUTURO });
      }
    });
}

// Bolivia (America/La_Paz) es UTC-4 todo el año, sin horario de verano.
const OFFSET_BOLIVIA_HORAS = 4;
const DATETIME_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * datetime-local ("2027-01-15T10:30") interpretado como hora de Bolivia → ISO UTC
 * ("2027-01-15T14:30:00.000Z"), sin depender de la zona del navegador o servidor.
 * null si está vacío o no es una fecha y hora válidas.
 */
export function horarioLocalAIso(valor: string): string | null {
  const partes = DATETIME_LOCAL.exec(valor);
  if (!partes) return null;

  const [anio, mes, dia, hora, minuto, segundo] = partes.slice(1).map((parte) => Number(parte ?? 0));
  if (hora > 23 || minuto > 59 || segundo > 59) return null;

  // Rechaza fechas que Date.UTC normalizaría en silencio (p. ej. 30 de febrero).
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;

  return new Date(Date.UTC(anio, mes - 1, dia, hora + OFFSET_BOLIVIA_HORAS, minuto, segundo)).toISOString();
}
