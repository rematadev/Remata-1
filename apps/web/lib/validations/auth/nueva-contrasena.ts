import { z } from 'zod';
import { passwordSchema } from '@/lib/validations/auth/password';

/** Same password rules and messages as the signup form. */
export const nuevaContrasenaSchema = z
  .object({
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
  .transform(({ password }) => ({ password }));

export type NuevaContrasenaInput = z.infer<typeof nuevaContrasenaSchema>;
