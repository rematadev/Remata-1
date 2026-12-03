import { z } from 'zod';
import { boliviaPhoneSchema } from '@/lib/validations/auth/phone';

export const verificationCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'El código debe tener 6 dígitos.')
});

export type VerificationCodeInput = z.infer<typeof verificationCodeSchema>;

export const verifyOtpSchema = z.object({
  phone: boliviaPhoneSchema.shape.phone,
  code: verificationCodeSchema.shape.code
});

export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
