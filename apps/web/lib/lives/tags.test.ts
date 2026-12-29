import { describe, expect, it } from 'vitest';
import { agregarTag, claveTag, palabrasBusqueda, sugerirTags } from './tags';

describe('claveTag', () => {
  it.each([
    ['Bebé', 'bebe'], ['bebés', 'Bebé'], ['#BEBE', 'bebé'], ['celulares', 'Celular'], ['luces', 'luz'],
    ['nenes', 'nene'], ['hombres', 'hombre'], ['relojes', 'reloj'], ['ropa de bebé', 'Ropa  bebés'],
  ])('%s y %s son el mismo tag', (a, b) => expect(claveTag(a)).toBe(claveTag(b)));

  it('no confunde palabras parecidas', () => {
    expect(claveTag('bebida')).not.toBe(claveTag('bebé'));
    expect(claveTag('mesa')).not.toBe(claveTag('mes'));
  });

  it('ignora las palabras de enlace', () => expect(palabrasBusqueda('Ropa para el bebé')).toEqual(['ropa', 'beb']));
});

describe('agregarTag', () => {
  it('guarda lo escrito, sin el #', () => expect(agregarTag([], ' #Ropa  de bebé ')).toEqual({ ok: true, tags: ['Ropa de bebé'] }));
  it.each([
    [['Bebé'], 'bebes', 'Ese tag ya está.'],
    [['a1', 'b1', 'c1', 'd1', 'e1'], 'ropa', 'Podés poner hasta 5 tags.'],
    [[], '#', 'Escribí al menos 2 letras.'],
    [[], 'de la', 'Escribí al menos 2 letras.'],
    [[], 'x'.repeat(31), 'Cada tag puede tener hasta 30 letras.'],
    [[], 'www.sitio.com', 'Usá solo letras, números y espacios.'],
  ])('%j + %s se rechaza', (tags, texto, error) => expect(agregarTag(tags, texto)).toEqual({ ok: false, error }));
  it('acepta 2 y 30 letras', () => {
    expect(agregarTag([], 'tv').ok).toBe(true);
    expect(agregarTag([], 'x'.repeat(30)).ok).toBe(true);
  });
});

describe('sugerirTags', () => {
  it('parte los nombres, ordena por repetición y saltea los puestos y "Otros"', () => {
    expect(sugerirTags(['Relojes, joyas y lentes', 'Ropa de bebé y niños', 'Ropa de bebé y niños', 'Otros'], ['joya']))
      .toEqual(['Ropa de bebé', 'Niños', 'Relojes', 'Lentes']);
  });
});
