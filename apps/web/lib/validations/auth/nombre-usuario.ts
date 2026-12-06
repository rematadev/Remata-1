import { z } from 'zod';

// Same rule as usuarios_nombre_usuario_formato_chk (stored lowercase).
const nombreUsuarioPattern = /^[a-z0-9_]{3,20}$/;

export const NOMBRE_USUARIO_FORMATO_MENSAJE =
  'El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.';

export function normalizeNombreUsuario(raw: string) {
  return raw.trim().toLowerCase();
}

/** Normalizes to lowercase and reports a single error per value. */
export const nombreUsuarioSchema = z.string().transform((raw, context) => {
  const value = normalizeNombreUsuario(raw);

  if (!value) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Elegí un nombre de usuario.' });
    return z.NEVER;
  }

  if (!nombreUsuarioPattern.test(value)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: NOMBRE_USUARIO_FORMATO_MENSAJE });
    return z.NEVER;
  }

  return value;
});
