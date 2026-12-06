import { z } from 'zod';
import { nombreUsuarioSchema } from '@/lib/validations/auth/nombre-usuario';
import { passwordSchema } from '@/lib/validations/auth/password';
import { boliviaPhoneSchema } from '@/lib/validations/auth/phone';

// The shared password rule lives in password.ts (registro, nueva contraseña,
// crear acceso and actualizar contraseña all use it).
export { passwordSchema };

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
