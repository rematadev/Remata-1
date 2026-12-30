export function rolDelToken(token: string | undefined): unknown {
  const payload = token?.split('.')[1];
  if (!payload) return undefined;
  try {
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return claims && typeof claims === 'object' && 'role' in claims ? claims.role : undefined;
  } catch {
    return undefined;
  }
}

// Auth conoce al usuario incluso durante un desafío. No exponer esa identidad
// a las rutas normales. Este filtro solo puede denegar: Auth valida la firma y
// la sesión de cualquier token que pase; Postgres aplica sus propios permisos.
export const authorizedFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.pathname.endsWith('/auth/v1/user')) {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (rolDelToken(headers.get('authorization')?.split(' ')[1]) !== 'authenticated') {
      return Response.json({ message: 'Sesión no verificada.' }, { status: 401 });
    }
  }
  return fetch(input, init);
};
