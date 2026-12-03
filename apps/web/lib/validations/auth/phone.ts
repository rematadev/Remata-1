import { z } from 'zod';

export const boliviaPhoneSchema = z.object({
  phone: z
    .string()
    .trim()
    .min(1, 'Compártenos tu celular para enviarte el código.')
    .regex(/^\d+$/, 'Escribe solo números, sin espacios ni guiones.')
    .length(8, 'Tu celular debe tener 8 dígitos.')
    .refine((value) => /^[67]\d{7}$/.test(value), 'Revisa tu número: en Bolivia suele empezar con 6 o 7.')
});

export type BoliviaPhoneInput = z.infer<typeof boliviaPhoneSchema>;

export function normalizeBoliviaPhone(rawPhone: string) {
  return rawPhone.replace(/\D/g, '').slice(0, 8);
}

export function toBoliviaE164(phone: string) {
  return `+591${phone}`;
}

export function fromBoliviaE164(phone: string | null | undefined) {
  if (!phone) {
    return '';
  }

  return normalizeBoliviaPhone(phone.replace(/^\+591/, ''));
}

export function formatBoliviaPhone(phone: string | null | undefined) {
  const normalizedPhone = normalizeBoliviaPhone(phone ?? '');

  if (normalizedPhone.length !== 8) {
    return normalizedPhone;
  }

  return `${normalizedPhone.slice(0, 3)} ${normalizedPhone.slice(3, 6)} ${normalizedPhone.slice(6)}`;
}
