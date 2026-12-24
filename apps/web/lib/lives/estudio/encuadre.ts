export type Lienzo = { width: number; height: number };
export type Encuadre = { index: number; x: number; y: number; width: number; height: number };

/** Como object-fit: cover: el canal BASIC no transcodifica y el 9:16 sale del navegador. */
export function encuadrar(ancho: number, alto: number, lienzo: Lienzo): Encuadre {
  if (!ancho || !alto) return { index: 0, x: 0, y: 0, ...lienzo };
  const escala = Math.max(lienzo.width / ancho, lienzo.height / alto);
  const width = Math.round(ancho * escala);
  const height = Math.round(alto * escala);
  return { index: 0, x: Math.round((lienzo.width - width) / 2), y: Math.round((lienzo.height - height) / 2), width, height };
}
