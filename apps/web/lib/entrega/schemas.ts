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
    subastaId: z.string().min(1, 'Orden inválida.'),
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
  subastaId: z.string().min(1, 'Orden inválida.'),
});

/** Valores del formulario: horario viene de un input datetime-local (hora local del navegador). */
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

      const instante = valor.horario ? new Date(valor.horario).getTime() : Number.NaN;
      if (Number.isNaN(instante)) {
        contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['horario'], message: MENSAJE_FECHA });
      } else if (instante <= Date.now()) {
        contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['horario'], message: MENSAJE_FUTURO });
      }
    });
}

/** datetime-local ("2026-12-07T10:30", hora local) → ISO UTC; null si no es una fecha. */
export function horarioLocalAIso(valor: string): string | null {
  if (!valor) return null;
  const instante = new Date(valor);
  return Number.isNaN(instante.getTime()) ? null : instante.toISOString();
}
