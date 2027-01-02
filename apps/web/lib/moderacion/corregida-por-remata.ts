/** La base rechaza con una excepción, no con un código en la respuesta. */
export const corregidaPorRemata = (error: unknown) => (error as { hint?: string } | null)?.hint === 'CORREGIDA_POR_REMATA';

export const CORREGIDA_POR_REMATA = 'Remata corrigió esta publicación y eso ya no se puede cambiar. No se guardó nada: dejá la descripción como estaba.';

export const CORREGIDA_AL_PUBLICAR = 'Remata corrigió esta publicación y eso ya no se puede cambiar. No se publicó: dejá lo que corrigió como estaba, sin sumar fotos, y probá de nuevo.';
