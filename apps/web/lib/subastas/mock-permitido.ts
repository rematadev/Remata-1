/** Sin Supabase, los datos de muestra solo valen con mock mode explícito o fuera de producción. */
export function mockPermitido(): boolean {
  return process.env.NEXT_PUBLIC_MOCK_MODE === 'true' || process.env.NODE_ENV !== 'production';
}
