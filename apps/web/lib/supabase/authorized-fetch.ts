// Auth conoce al usuario incluso durante un desafío. No exponer esa identidad
// a las rutas normales. Este filtro solo puede denegar: Auth valida la firma y
// la sesión de cualquier token que pase; Postgres aplica sus propios permisos.
export const authorizedFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.pathname.endsWith('/auth/v1/user')) {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const payload = headers.get('authorization')?.split('.')[1];
    let permitido = false;
    if (payload) {
      try {
        const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
        permitido = !!claims && typeof claims === 'object' && 'role' in claims && claims.role === 'authenticated';
      } catch {
        permitido = false;
      }
    }
    if (!permitido) return Response.json({ message: 'Sesión no verificada.' }, { status: 401 });
  }
  return fetch(input, init);
};
