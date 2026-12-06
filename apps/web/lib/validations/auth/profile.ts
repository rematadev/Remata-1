import { z } from 'zod';
import { CIUDADES_BOLIVIA } from '@/lib/supabase/types';
import { boliviaPhoneSchema } from '@/lib/validations/auth/phone';

export const NOMBRE_REQUERIDO_MENSAJE = 'Ingresá tu nombre.';
export const NOMBRE_FORMATO_MENSAJE =
  'Tu nombre tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion).';
export const APELLIDO_REQUERIDO_MENSAJE = 'Ingresá tu apellido.';
export const APELLIDO_FORMATO_MENSAJE =
  'Tu apellido tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion).';
export const EMAIL_INVALIDO_MENSAJE = 'Ingresá un email válido.';
export const CIUDAD_INVALIDA_MENSAJE = 'Elegí una ciudad de la lista.';
export const ZONA_LARGA_MENSAJE = 'La zona puede tener hasta 60 caracteres.';

// Same rules as the usuarios_nombre_chk / usuarios_apellido_chk /
// usuarios_email_chk constraints (20261206120000_datos_cuenta.sql).
const nombrePropioPattern = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ](?:[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])?$/;
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function nombrePropioSchema(requerido: string, formato: string) {
  return z
    .string({ required_error: requerido, invalid_type_error: requerido })
    .trim()
    .superRefine((value, context) => {
      if (value === '') {
        context.addIssue({ code: z.ZodIssueCode.custom, message: requerido });
        return;
      }

      if (value.length < 2 || value.length > 40 || !nombrePropioPattern.test(value)) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: formato });
      }
    });
}

// Optional text: trimmed, and blank means "not provided".
const textoOpcional = (value: unknown) => {
  if (typeof value !== 'string') {
    return value;
  }

  const recortado = value.trim();
  return recortado === '' ? undefined : recortado;
};

/** Account data (S2): nombre, apellido, email required; ciudad, zona optional. */
export const datosCuentaShape = {
  nombre: nombrePropioSchema(NOMBRE_REQUERIDO_MENSAJE, NOMBRE_FORMATO_MENSAJE),
  apellido: nombrePropioSchema(APELLIDO_REQUERIDO_MENSAJE, APELLIDO_FORMATO_MENSAJE),
  email: z
    .string({ required_error: EMAIL_INVALIDO_MENSAJE, invalid_type_error: EMAIL_INVALIDO_MENSAJE })
    .trim()
    .toLowerCase()
    .max(254, EMAIL_INVALIDO_MENSAJE)
    .regex(emailPattern, EMAIL_INVALIDO_MENSAJE),
  ciudad: z
    .preprocess(
      textoOpcional,
      z.enum(CIUDADES_BOLIVIA, { errorMap: () => ({ message: CIUDAD_INVALIDA_MENSAJE }) }).optional()
    )
    .transform((value) => value ?? null),
  zona: z
    .preprocess(textoOpcional, z.string().max(60, ZONA_LARGA_MENSAJE).optional())
    .transform((value) => value ?? null),
  mostrarTelefono: z.boolean().default(false)
};

export const datosCuentaSchema = z.object(datosCuentaShape);

export type DatosCuentaInput = z.infer<typeof datosCuentaSchema>;

const storeSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeStoreSlug(rawSlug: string) {
  return rawSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const storeSlugSchema = z
  .string()
  .trim()
  .min(3, 'Tu tienda necesita al menos 3 caracteres.')
  .max(24, 'Tu tienda no puede pasar de 24 caracteres.')
  .transform((value) => normalizeStoreSlug(value))
  .refine((value) => storeSlugPattern.test(value), {
    message: 'Usa letras minúsculas, números o guiones simples.'
  });

export const profileCompletionSchema = z.object({
  ...datosCuentaShape,
  phone: boliviaPhoneSchema.shape.phone,
  isSeller: z.boolean(),
  storeSlug: z.string().trim().optional()
}).superRefine((value, context) => {
  if (!value.isSeller) {
    return;
  }

  if (!value.storeSlug) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Elige el nombre corto de tu tienda.',
      path: ['storeSlug']
    });
    return;
  }

  const parsedSlug = storeSlugSchema.safeParse(value.storeSlug);

  if (!parsedSlug.success) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: parsedSlug.error.issues[0]?.message ?? 'Revisa el slug de tu tienda.',
      path: ['storeSlug']
    });
  }
}).transform((value) => ({
  nombre: value.nombre,
  apellido: value.apellido,
  email: value.email,
  ciudad: value.ciudad,
  zona: value.zona,
  mostrarTelefono: value.mostrarTelefono,
  phone: value.phone,
  isSeller: value.isSeller,
  storeSlug: value.isSeller && value.storeSlug ? normalizeStoreSlug(value.storeSlug) : null
}));

export type ProfileCompletionInput = z.infer<typeof profileCompletionSchema>;

/** Raw account data fields of a form, ready for datosCuentaSchema. */
export function datosCuentaDesdeFormData(formData: FormData) {
  const texto = (campo: string) => {
    const valor = formData.get(campo);
    return typeof valor === 'string' ? valor : '';
  };

  return {
    nombre: texto('nombre'),
    apellido: texto('apellido'),
    email: texto('email'),
    ciudad: texto('ciudad'),
    zona: texto('zona'),
    mostrarTelefono: formData.get('mostrarTelefono') === 'on'
  };
}
