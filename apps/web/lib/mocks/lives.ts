/** Lives de muestra para NEXT_PUBLIC_MOCK_MODE (mismos casos que el diseño aprobado). */
import type { Live, Mensaje, ProductoLive } from '@/lib/lives/feed/types';

export const MOCK_LIVE_CASA = '11111111-1111-4111-8111-111111111111';
export const MOCK_LIVE_MUSICA = '22222222-2222-4222-8222-222222222222';
export const MOCK_LIVE_ZAPAS = '33333333-3333-4333-8333-333333333333';

const svg = (cuerpo: string, caja = '0 0 100 100') =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${caja}" preserveAspectRatio="xMidYMid slice">${cuerpo}</svg>`)}`;

const DIBUJOS = {
  sillon:
    '<path d="M22 46V30q0-12 12-12h32q12 0 12 12v16" fill="#154B70"/><rect x="12" y="42" width="16" height="34" rx="8" fill="#103B59"/><rect x="72" y="42" width="16" height="34" rx="8" fill="#103B59"/><rect x="24" y="52" width="52" height="22" rx="6" fill="#1E5F8C"/><path d="M26 76v10M74 76v10" stroke="#0F172A" stroke-width="5" stroke-linecap="round"/>',
  lampara:
    '<path d="M34 16h32l12 30H22z" fill="#E1EBF5" stroke="#334155" stroke-width="2"/><path d="M50 46v34" stroke="#334155" stroke-width="5"/><ellipse cx="50" cy="84" rx="20" ry="6" fill="#334155"/>',
  mesa: '<rect x="10" y="36" width="80" height="11" rx="4" fill="#59142A"/><path d="M20 47v36M80 47v36M20 66h60" stroke="#59142A" stroke-width="6" stroke-linecap="round"/>',
  guitarra:
    '<path d="M50 8v44" stroke="#334155" stroke-width="7"/><rect x="43" y="4" width="14" height="12" rx="3" fill="#0F172A"/><path d="M50 44c-16 0-17 12-13 20-14 6-10 30 13 30s27-24 13-30c4-8 3-20-13-20z" fill="#761B36"/><circle cx="50" cy="66" r="7" fill="#0F172A"/>',
  zapatillas:
    '<path d="M10 66V42q12 8 22 0l20 14q8 6 24 7 14 1 14 12z" fill="#A31D48"/><path d="M8 66h83v7q0 5-6 5H14q-6 0-6-6z" fill="#E9EEF1" stroke="#334155" stroke-width="2"/>',
};

const escena = (fondo: string, ropa: string, pelo: string, dibujo: string) =>
  svg(
    `<rect width="390" height="844" fill="${fondo}"/><rect y="600" width="390" height="244" fill="#334155"/><path d="M88 640q-6-206 62-240 45-20 90 0 68 34 62 240z" fill="${ropa}"/><rect x="172" y="330" width="46" height="70" rx="20" fill="#B97A56"/><path d="M128 300q-8-102 67-102t67 102q2 60-14 78-8-60-22-82-40 6-72-8-8 44-14 90-14-26-12-78z" fill="${pelo}"/><ellipse cx="195" cy="290" rx="47" ry="58" fill="#C98B66"/><circle cx="177" cy="292" r="4.5" fill="#0F172A"/><circle cx="213" cy="292" r="4.5" fill="#0F172A"/><path d="M178 318q17 14 34 0" stroke="#0F172A" stroke-width="3.5" fill="none" stroke-linecap="round"/><svg x="85" y="405" width="220" height="220" viewBox="0 0 100 100">${dibujo}</svg>`,
    '0 0 390 844',
  );

type Extra = Partial<Pick<ProductoLive, 'estado' | 'venceEn' | 'compradorNombre' | 'pujaMasAlta' | 'salioEn'>>;

export function crearLivesMock(ahora: number): { lives: Live[]; mensajes: Record<string, Mensaje[]> } {
  const salida = new Date(ahora).toISOString();
  const item = (
    liveId: string, id: string, titulo: string, precio: number, dibujo: string, detalle: string, descripcion: string, extra: Extra = {},
  ): ProductoLive => ({
    id, liveId, productoId: `producto-${id}`, titulo, foto: svg(dibujo), detalle, descripcion, precio, moneda: 'BOB',
    orden: 0, salioEn: null, estado: 'disponible', venceEn: null, compradorNombre: null, pujaMasAlta: null, ...extra,
  });
  const live = (
    id: string, vendedorNombre: string, zona: string, espectadores: number, poster: string, tags: string[], productos: ProductoLive[],
  ): Live => ({
    id, vendedorId: `vendedor-${id}`, vendedorNombre, zona, titulo: `Live de ${vendedorNombre}`, estado: 'en_vivo',
    playbackUrl: `https://mock.playback.invalid/${id}.m3u8`, poster, productoMostradoId: productos[0]?.id ?? null,
    mensajesOcultos: [], espectadores, tags,
    productos: productos.map((p, i) => ({ ...p, orden: i + 1, salioEn: i === 0 ? salida : p.salioEn })),
  });
  const mensajes = (lista: [string, string, boolean?][], liveId: string): Mensaje[] =>
    lista.map(([autorNombre, texto, vende], i) => ({
      id: `${liveId}-m${i}`, esVendedor: Boolean(vende), autorNombre, texto,
      creadoEn: new Date(ahora - (lista.length - i) * 1000).toISOString(),
    }));

  return {
    lives: [
      live(MOCK_LIVE_CASA, 'Valeria Rojas', 'Equipetrol', 128, escena('#64748B', '#E1EBF5', '#2A1A14', DIBUJOS.sillon), ['Muebles', 'Hogar'], [
        item(MOCK_LIVE_CASA, 'sillon', 'Sillón tapizado azul', 650, DIBUJOS.sillon, 'Buen estado', 'Tapizado de tela azul, sin manchas.', { pujaMasAlta: 480 }),
        item(MOCK_LIVE_CASA, 'mesa', 'Mesa de comedor', 900, DIBUJOS.mesa, 'Buen estado', 'Mesa de madera para seis personas.', { pujaMasAlta: 720 }),
        item(MOCK_LIVE_CASA, 'guitarra-casa', 'Guitarra criolla', 420, DIBUJOS.guitarra, 'Buen estado', 'Incluye funda. Cuerdas recién cambiadas.'),
        item(MOCK_LIVE_CASA, 'lampara', 'Lámpara de mesa', 120, DIBUJOS.lampara, 'Como nuevo', 'Pantalla de tela, luz cálida.', { salioEn: salida }),
        item(MOCK_LIVE_CASA, 'velador', 'Velador de noche', 95, DIBUJOS.lampara, 'Buen estado', 'Velador con pantalla de tela.', { salioEn: salida, estado: 'vendido' }),
      ]),
      live(MOCK_LIVE_MUSICA, 'Diego Suárez', 'Centro', 46, escena('#475569', '#154B70', '#0F172A', DIBUJOS.guitarra), ['Instrumentos', 'Música'], [
        item(MOCK_LIVE_MUSICA, 'guitarra', 'Guitarra criolla con funda', 420, DIBUJOS.guitarra, 'Usada, buen estado', 'Incluye funda y cuerdas nuevas.', {
          estado: 'reservado', compradorNombre: 'Andrea S.', venceEn: new Date(ahora + 760_000).toISOString(),
        }),
        item(MOCK_LIVE_MUSICA, 'lampara-escritorio', 'Lámpara de escritorio', 95, DIBUJOS.lampara, 'Buen estado', 'Lámpara de escritorio con brazo ajustable.'),
      ]),
      live(MOCK_LIVE_ZAPAS, 'Lucía Méndez', 'Villa 1ro de Mayo', 73, escena('#94A3B8', '#761B36', '#3B1F14', DIBUJOS.zapatillas), ['Calzado', 'Deporte'], [
        item(MOCK_LIVE_ZAPAS, 'zapatillas', 'Zapatillas talla 39', 280, DIBUJOS.zapatillas, 'Nuevas, sin caja', 'Zapatillas sin uso, talle 39.'),
      ]),
    ],
    mensajes: {
      [MOCK_LIVE_CASA]: mensajes(
        [['Rodrigo G.', '¿Tiene alguna mancha?'], ['Carla M.', '¿Entregás en el Plan 3000?'], ['Valeria R.', 'Sin manchas, y sí, coordinamos la entrega', true]],
        MOCK_LIVE_CASA,
      ),
      [MOCK_LIVE_MUSICA]: mensajes(
        [['Andrea S.', '¿Las cuerdas son nuevas?'], ['Diego S.', 'Sí, las cambié la semana pasada', true]],
        MOCK_LIVE_MUSICA,
      ),
      [MOCK_LIVE_ZAPAS]: mensajes(
        [['Jorge M.', '¿Hay en 41?'], ['Lucía M.', 'En 41 no me queda, solo este par', true]],
        MOCK_LIVE_ZAPAS,
      ),
    },
  };
}
