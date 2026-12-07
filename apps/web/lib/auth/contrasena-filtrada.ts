import { createHash } from 'node:crypto';

// Server-only by intent ("server-only" is not installed): node:crypto keeps it
// out of client bundles; only server actions import it.

export const CONTRASENA_FILTRADA = 'Esa contraseña apareció en filtraciones de datos. Elegí otra.';

const RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 3000;

/**
 * S4: Have I Been Pwned range API with k-anonymity. Only the first 5 hex chars
 * of the SHA-1 leave the server; the suffix is compared locally. Padding
 * (`Add-Padding`) hides the real response size; padded entries have count 0.
 *
 * true = leaked, false = not found, null = check unavailable (fail-open, logged).
 * `fetchImpl` is injectable for tests.
 */
export async function contrasenaFiltrada(
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean | null> {
  const hash = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const prefijo = hash.slice(0, 5);
  const sufijo = hash.slice(5);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const respuesta = await fetchImpl(`${RANGE_URL}${prefijo}`, {
      method: 'GET',
      headers: { 'Add-Padding': 'true', 'User-Agent': 'Remata-password-check' },
      signal: controller.signal,
      cache: 'no-store'
    });

    if (!respuesta.ok) {
      console.error('[contrasenaFiltrada] respuesta inesperada', { status: respuesta.status });
      // Free the pooled connection instead of leaving the body unread.
      await respuesta.body?.cancel().catch(() => undefined);
      return null;
    }

    const cuerpo = await respuesta.text();

    for (const linea of cuerpo.split('\n')) {
      const [candidato, conteo] = linea.trim().split(':');

      if (candidato?.toUpperCase() === sufijo && Number.parseInt(conteo ?? '0', 10) > 0) {
        return true;
      }
    }

    return false;
  } catch (error) {
    // Only the error name: never the password, the hash or the prefix.
    console.error('[contrasenaFiltrada] no se pudo consultar', {
      error: error instanceof Error ? error.name : 'desconocido'
    });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
