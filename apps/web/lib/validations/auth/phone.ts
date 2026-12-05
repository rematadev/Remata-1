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
  const digits = rawPhone.replace(/\D/g, '');
  // Supabase Auth stores phones as E.164 without the plus sign (59171111111).
  const local = digits.length === 11 && digits.startsWith('591') ? digits.slice(3) : digits;
  return local.slice(0, 8);
}

export function toBoliviaE164(phone: string) {
  return `+591${phone}`;
}

export function fromBoliviaE164(phone: string | null | undefined) {
  if (!phone) {
    return '';
  }

  return normalizeBoliviaPhone(phone);
}

export function formatBoliviaPhone(phone: string | null | undefined) {
  const normalizedPhone = normalizeBoliviaPhone(phone ?? '');

  if (normalizedPhone.length !== 8) {
    return normalizedPhone;
  }

  return `${normalizedPhone.slice(0, 3)} ${normalizedPhone.slice(3, 6)} ${normalizedPhone.slice(6)}`;
}
