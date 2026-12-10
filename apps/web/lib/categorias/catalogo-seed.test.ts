import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIAS } from './catalogo';

// The taxonomy lives twice: in this catalog and in the migration seed.
// If they drift, the publish form offers ids the database foreign key rejects.
const MIGRACION = resolve(__dirname, '../../../../supabase/migrations/20261210120000_subcategorias.sql');

function filasDelSeed(): string[] {
  const sql = readFileSync(MIGRACION, 'utf8');
  const filas = [...sql.matchAll(/^\s*\('([^']+)',\s*'([^']+)',\s*'((?:[^']|'')+)',\s*(\d+)\)/gm)];
  return filas.map(([, id, categoriaId, nombre, orden]) =>
    [id, categoriaId, nombre.replace(/''/g, "'"), orden].join('|'),
  );
}

function filasDelCatalogo(): string[] {
  return CATEGORIAS.flatMap((categoria) =>
    categoria.subcategorias.map((sub) => [sub.id, categoria.id, sub.nombre, String(sub.orden)].join('|')),
  );
}

describe('catálogo vs. seed de la migración', () => {
  it('tienen las mismas subcategorías con igual id, categoría, nombre y orden', () => {
    const seed = filasDelSeed();
    expect(seed).toHaveLength(63);
    expect([...seed].sort()).toEqual([...filasDelCatalogo()].sort());
  });
});
