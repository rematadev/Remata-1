import qrcode from 'qrcode-generator';

// Zona de silencio que piden los lectores de QR.
const MARGEN = 4;
const LADO_MINIMO = 512;

function modulos(contenido: string) {
  const qr = qrcode(0, 'M');
  qr.addData(contenido);
  qr.make();
  const lado = qr.getModuleCount();
  const oscuros: [number, number][] = [];
  for (let y = 0; y < lado; y += 1) {
    for (let x = 0; x < lado; x += 1) if (qr.isDark(y, x)) oscuros.push([x, y]);
  }
  return { lado: lado + MARGEN * 2, oscuros };
}

// Negro sobre blanco fijos: un QR con los colores del tema puede no leerse.
export function QrPago({ contenido, className }: { contenido: string; className?: string }) {
  const { lado, oscuros } = modulos(contenido);
  return (
    <svg
      className={className}
      viewBox={`${-MARGEN} ${-MARGEN} ${lado} ${lado}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR para pagar"
    >
      <rect x={-MARGEN} y={-MARGEN} width={lado} height={lado} fill="#fff" />
      <path fill="#000" d={oscuros.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')} />
    </svg>
  );
}

export function pintarQr(lienzo: HTMLCanvasElement, contenido: string) {
  const { lado, oscuros } = modulos(contenido);
  // Escala entera: sin bordes borrosos.
  const escala = Math.ceil(LADO_MINIMO / lado);
  lienzo.width = lienzo.height = lado * escala;
  const contexto = lienzo.getContext('2d');
  if (!contexto) return false;
  contexto.fillStyle = '#ffffff';
  contexto.fillRect(0, 0, lado * escala, lado * escala);
  contexto.fillStyle = '#000000';
  for (const [x, y] of oscuros) contexto.fillRect((x + MARGEN) * escala, (y + MARGEN) * escala, escala, escala);
  return true;
}

export function archivoQr(contenido: string, nombre: string): { url: string; archivo: File } | null {
  const lienzo = document.createElement('canvas');
  if (!pintarQr(lienzo, contenido)) return null;
  const url = lienzo.toDataURL('image/png');
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return { url, archivo: new File([bytes], nombre, { type: 'image/png' }) };
}
