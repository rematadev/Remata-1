import { z } from 'zod';
import { boliviaPhoneSchema } from '@/lib/validations/auth/phone';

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
  fullName: z.string().trim().min(3, 'Cuéntanos tu nombre completo.').max(80, 'Mantenlo dentro de 80 caracteres.'),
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
  fullName: value.fullName.trim(),
  phone: value.phone,
  isSeller: value.isSeller,
  storeSlug: value.isSeller && value.storeSlug ? normalizeStoreSlug(value.storeSlug) : null
}));

export type ProfileCompletionInput = z.infer<typeof profileCompletionSchema>;
