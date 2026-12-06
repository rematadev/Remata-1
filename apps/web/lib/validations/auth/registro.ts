import { z } from 'zod';
import { nombreUsuarioSchema } from '@/lib/validations/auth/nombre-usuario';
import { boliviaPhoneSchema } from '@/lib/validations/auth/phone';

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt (Supabase Auth) ignores anything past 72 bytes.
export const PASSWORD_MAX_LENGTH = 72;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Tu contraseña necesita al menos ${PASSWORD_MIN_LENGTH} caracteres.`)
  .max(PASSWORD_MAX_LENGTH, `Tu contraseña no puede pasar de ${PASSWORD_MAX_LENGTH} caracteres.`);

// boliviaPhoneSchema stacks several messages for one bad value; the signup
// form shows only the first one.
const celularSchema = z.string().transform((raw, context) => {
  const parsed = boliviaPhoneSchema.shape.phone.safeParse(raw);

  if (!parsed.success) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: parsed.error.issues[0]?.message ?? 'Revisa tu número.'
    });
    return z.NEVER;
  }

  return parsed.data;
});

export const registroSchema = z
  .object({
    nombreUsuario: nombreUsuarioSchema,
    phone: celularSchema,
    password: passwordSchema,
    confirmarPassword: z.string().min(1, 'Confirmá tu contraseña.')
  })
  .superRefine((value, context) => {
    if (value.confirmarPassword && value.confirmarPassword !== value.password) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Las contraseñas no coinciden.',
        path: ['confirmarPassword']
      });
    }
  })
  .transform(({ nombreUsuario, phone, password }) => ({ nombreUsuario, phone, password }));

export type RegistroInput = z.infer<typeof registroSchema>;
