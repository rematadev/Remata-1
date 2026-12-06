import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt (Supabase Auth) ignores anything past 72 bytes, so the limit is in UTF-8 bytes.
export const PASSWORD_MAX_BYTES = 72;

/** Supabase weak_password (config `password_requirements`): generic on purpose. */
export const CONTRASENA_NO_CUMPLE_REQUISITOS = 'La contraseña no cumple los requisitos de seguridad.';

const DEMASIADO_LARGA = 'La contraseña es demasiado larga.';

type ReglaContrasena = {
  id: 'largo' | 'mayuscula' | 'minuscula' | 'numero' | 'simbolo';
  /** Short label for the live checklist under the field. */
  etiqueta: string;
  /** Error shown when the rule fails. */
  mensaje: string;
  cumple: (password: string) => boolean;
};

// Letters and digits are ASCII to match Supabase `lower_upper_letters_digits_symbols`
// (A-Z, a-z, 0-9). A symbol is any character that is not a letter or a digit.
export const REGLAS_CONTRASENA: readonly ReglaContrasena[] = [
  {
    id: 'largo',
    etiqueta: `${PASSWORD_MIN_LENGTH} caracteres o más`,
    mensaje: `La contraseña necesita al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
    cumple: (password) => password.length >= PASSWORD_MIN_LENGTH
  },
  {
    id: 'mayuscula',
    etiqueta: 'Una letra mayúscula',
    mensaje: 'Agregá al menos una letra mayúscula.',
    cumple: (password) => /[A-Z]/.test(password)
  },
  {
    id: 'minuscula',
    etiqueta: 'Una letra minúscula',
    mensaje: 'Agregá al menos una letra minúscula.',
    cumple: (password) => /[a-z]/.test(password)
  },
  {
    id: 'numero',
    etiqueta: 'Un número',
    mensaje: 'Agregá al menos un número.',
    cumple: (password) => /[0-9]/.test(password)
  },
  {
    id: 'simbolo',
    etiqueta: 'Un símbolo (# ! @ -)',
    mensaje: 'Agregá al menos un símbolo (por ejemplo # ! @ -).',
    // Exactly the symbol set Supabase Auth checks (lower_upper_letters_digits_symbols).
    cumple: (password) => /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/.test(password)
  }
];

function excedeBytes(password: string) {
  return new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES;
}

/** One issue per failing rule, so forms can list all of them at once. */
export const passwordSchema = z.string().superRefine((password, context) => {
  for (const regla of REGLAS_CONTRASENA) {
    if (!regla.cumple(password)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: regla.mensaje });
    }
  }

  if (excedeBytes(password)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: DEMASIADO_LARGA });
  }
});

export function cumpleReglasContrasena(password: string) {
  return passwordSchema.safeParse(password).success;
}

export function estadoReglasContrasena(password: string) {
  return REGLAS_CONTRASENA.map(({ id, etiqueta, cumple }) => ({
    id,
    etiqueta,
    cumple: cumple(password)
  }));
}
