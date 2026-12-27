// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { textoAviso, type Aviso, type DatosAviso, type TipoAviso } from './texto';

const BASE = 'https://remata.bo';
const BASE_LARGA = `https://${'a'.repeat(29)}.bo`;
const SUBASTA = '22222222-2222-4222-8222-222222222222';
const ORDEN = '33333333-3333-4333-8333-333333333333';
// 28/12/2026 18:00 en Bolivia.
const HORARIO = '2026-12-28T22:00:00+00:00';

const BASICO = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const EXTENDIDO = '^{}\\[~]|€\f';

/** Unidades GSM-7; falla con cualquier carácter que obligue a UCS-2. */
function unidades(texto: string) {
  return [...texto].reduce((total, c) => {
    if (BASICO.includes(c)) return total + 1;
    if (EXTENDIDO.includes(c)) return total + 2;
    throw new Error(`fuera de GSM-7: ${c}`);
  }, 0);
}

const aviso = (tipo: TipoAviso, datos: Partial<DatosAviso> = {}): Aviso => ({
  tipo,
  datos: {
    rol: 'comprador', titulo: 'Cafetera', orden_id: ORDEN, subasta_id: SUBASTA, horario: HORARIO,
    costo: 18, paga: 'comprador', modalidad: 'delivery', ...datos,
  },
});
const texto = (tipo: TipoAviso, datos: Partial<DatosAviso> = {}) => textoAviso(aviso(tipo, datos), BASE);
const URL_SUBASTA = `${BASE}/ordenes/${SUBASTA}`;

describe('textoAviso', () => {
  it.each<[TipoAviso, Partial<DatosAviso>, string]>([
    ['recordatorio', {}, 'Remata: Cafetera te llega a las 18:00. Miralo aca:'],
    ['recordatorio', { rol: 'vendedor' }, 'Remata: Cafetera a las 18:00. Carga cuanto cobra Yango:'],
    ['recordatorio', { rol: 'vendedor', paga: 'vendedor' }, 'Remata: Cafetera sale a las 18:00. Pedi el Yango aca:'],
    ['recordatorio', { rol: 'vendedor', paga: null }, 'Remata: entregas Cafetera a las 18:00. Miralo aca:'],
    ['recordatorio', { modalidad: 'pickup', paga: null }, 'Remata: retiras Cafetera a las 18:00. Mira donde:'],
    ['recordatorio', { rol: 'vendedor', modalidad: 'pickup', paga: null }, 'Remata: retiran Cafetera a las 18:00. Miralo aca:'],
    ['costo', {}, 'Remata: Cafetera: pagas Bs 18 al Yango. Aproba antes de 18:00:'],
    ['costo', { costo: '18.50' }, 'Remata: Cafetera: pagas Bs 18,50 al Yango. Aproba antes de 18:00:'],
    ['costo_aprobado', { rol: 'vendedor' }, 'Remata: Yango de Cafetera aprobado. Pedilo desde las 17:45:'],
    ['te_llego', {}, 'Remata: ¿te llego Cafetera? Respondenos aca:'],
    ['reclamo', { rol: 'vendedor' }, 'Remata: hay un reclamo por Cafetera. Entra a verlo:'],
    ['sin_envio', {}, 'Remata: no salio Cafetera. Elegi otro horario aca:'],
    ['sin_envio', { rol: 'vendedor' }, 'Remata: no salio el envio de Cafetera. Miralo aca:'],
    ['horario_liberado', {}, 'Remata: sin pago, Cafetera quedo sin horario. Miralo aca:'],
    ['horario_cambiado', {}, 'Remata: Cafetera cambio al 28/12 18:00. Miralo aca:'],
    ['resuelto', {}, 'Remata: resolvimos lo de Cafetera. Entra a verlo:'],
  ])('%s %o', (tipo, datos, frase) => {
    expect(texto(tipo, datos)).toBe(`${frase} ${URL_SUBASTA}`);
  });

  it('una venta de live enlaza a su orden', () => {
    expect(texto('te_llego', { subasta_id: null })).toContain(` ${BASE}/ordenes/live/${ORDEN}`);
  });

  it.each([
    ['Cámara Sony Alpha', 'Camara Sony Alpha'],
    ['Sofá “Ñandú” 🔥 2x1', 'Sofa Ñandu 2x1'],
    ['Entrá a http://malo.com/x?a=1', 'Entra a http malo com x a 1'],
  ])('deja en el título solo letras, números y espacios: %s', (titulo, limpio) => {
    expect(texto('resuelto', { titulo })).toBe(`Remata: resolvimos lo de ${limpio}. Entra a verlo: ${URL_SUBASTA}`);
  });

  it.each([
    ['comprador', 'tu compra'],
    ['vendedor', 'tu venta'],
  ] as const)('sin nada legible en el título, al %s le dice %s', (rol, esperado) => {
    expect(texto('resuelto', { rol, titulo: '🔥🔥🔥' })).toContain(`lo de ${esperado}.`);
  });

  const TIPOS: TipoAviso[] = ['recordatorio', 'costo', 'costo_aprobado', 'te_llego', 'reclamo', 'sin_envio',
    'horario_liberado', 'horario_cambiado', 'resuelto'];
  const COMBINACIONES = TIPOS.flatMap((tipo) =>
    (['comprador', 'vendedor'] as const).flatMap((rol) =>
      (['delivery', 'pickup'] as const).flatMap((modalidad) =>
        (['comprador', 'vendedor', null] as const).flatMap((paga) =>
          [SUBASTA, null].map((subasta_id) => ({ tipo, rol, modalidad, paga, subasta_id }))))));

  it('todo entra en un SMS, con título largo, emojis, enlaces, el costo más caro y una URL de 40', () => {
    expect(BASE_LARGA).toHaveLength(40);
    const titulos = [`🔥 www.x.com {[€]} ${'Ñandú '.repeat(40)}`.slice(0, 200), 'x'.repeat(200), '🔥'.repeat(100), 'TV'];
    for (const { tipo, ...datos } of COMBINACIONES) {
      for (const titulo of titulos) {
        const salida = textoAviso(aviso(tipo, { ...datos, titulo, costo: 999.99 }), BASE_LARGA);
        const enlace = datos.subasta_id ? `${BASE_LARGA}/ordenes/${SUBASTA}` : `${BASE_LARGA}/ordenes/live/${ORDEN}`;
        expect(unidades(salida), salida).toBeLessThanOrEqual(160);
        expect(salida.startsWith('Remata: ')).toBe(true);
        expect(salida.endsWith(` ${enlace}`), salida).toBe(true);
        expect(salida).not.toMatch(/ {2}|www\./);
      }
    }
  });

  it('recorta solo el título y usa todo el lugar', () => {
    const salida = textoAviso(aviso('resuelto', { titulo: 'x'.repeat(200), subasta_id: null }), BASE_LARGA);
    expect(unidades(salida)).toBe(160);
  });
});
