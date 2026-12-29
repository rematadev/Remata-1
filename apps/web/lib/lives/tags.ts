/** Reglas de los tags de un live. `palabrasBusqueda` tiene que dar lo mismo que `public.palabras_busqueda` en la base. */
export const MAXIMO_TAGS = 5;
export const MINIMO_LETRAS_TAG = 2;
export const MAXIMO_LETRAS_TAG = 30;
export const NOTA_TAGS = 'Son opcionales, pero ayudan a que tu live le aparezca al público correcto.';

const VACIAS = new Set(['a', 'al', 'con', 'de', 'del', 'e', 'el', 'en', 'la', 'las', 'los', 'o', 'para', 'por', 'u', 'un', 'una', 'unas', 'unos', 'y']);
const PERMITIDOS = /^[a-z0-9áéíóúüñàèìòùâêîôûãõç ]+$/;

/** Junta singular y plural: "bebé" y "bebés", "celular" y "celulares", "luz" y "luces". */
function raiz(palabra: string): string {
  let p = palabra;
  if (p.length > 3 && p.endsWith('s')) p = p.slice(0, -1);
  if (p.length > 3 && p.endsWith('e')) p = p.slice(0, -1);
  return p.endsWith('z') ? `${p.slice(0, -1)}c` : p;
}

export function palabrasBusqueda(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !VACIAS.has(p))
    .map(raiz);
}

/** Dos tags con la misma clave son el mismo tag. */
export const claveTag = (tag: string): string => palabrasBusqueda(tag).join(' ');

export const limpiarTag = (texto: string): string => texto.normalize('NFC').replace(/#/g, ' ').replace(/\s+/g, ' ').trim();

export type ResultadoTag = { ok: true; tags: string[] } | { ok: false; error: string };

export function agregarTag(tags: string[], texto: string): ResultadoTag {
  const tag = limpiarTag(texto);
  const clave = claveTag(tag);
  if (tag.length < MINIMO_LETRAS_TAG || !clave) return { ok: false, error: 'Escribí al menos 2 letras.' };
  if (tag.length > MAXIMO_LETRAS_TAG) return { ok: false, error: `Cada tag puede tener hasta ${MAXIMO_LETRAS_TAG} letras.` };
  if (!PERMITIDOS.test(tag.toLowerCase())) return { ok: false, error: 'Usá solo letras, números y espacios.' };
  if (tags.some((t) => claveTag(t) === clave)) return { ok: false, error: 'Ese tag ya está.' };
  if (tags.length >= MAXIMO_TAGS) return { ok: false, error: `Podés poner hasta ${MAXIMO_TAGS} tags.` };
  return { ok: true, tags: [...tags, tag] };
}

/** "Ropa de bebé y niños" sugiere "Ropa de bebé" y "Niños". Los más repetidos entre los productos van primero. */
export function sugerirTags(subcategorias: string[], tags: string[]): string[] {
  const puestos = new Set(tags.map(claveTag));
  const veces = new Map<string, { tag: string; n: number }>();
  for (const parte of subcategorias.flatMap((s) => s.split(/,| y /))) {
    const limpia = limpiarTag(parte);
    const clave = claveTag(limpia);
    if (!clave || clave === 'otro' || puestos.has(clave)) continue;
    const tag = limpia.charAt(0).toUpperCase() + limpia.slice(1);
    if (!agregarTag([], tag).ok) continue;
    veces.set(clave, { tag, n: (veces.get(clave)?.n ?? 0) + 1 });
  }
  return [...veces.values()].sort((a, b) => b.n - a.n).slice(0, 6).map((v) => v.tag);
}
