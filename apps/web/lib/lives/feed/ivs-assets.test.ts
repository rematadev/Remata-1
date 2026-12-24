// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dist = path.dirname(createRequire(import.meta.url).resolve('amazon-ivs-player'));
const assets = path.join(dist, 'assets');
const publico = path.resolve(__dirname, '../../../public/ivs');

describe('archivos de IVS servidos desde public/ivs', () => {
  it.each(['amazon-ivs-wasmworker.min.js', 'amazon-ivs-wasmworker.min.wasm'])(
    '%s es idéntico al del paquete instalado',
    (nombre) => {
      expect(readFileSync(path.join(publico, nombre)).equals(readFileSync(path.join(assets, nombre)))).toBe(true);
    },
  );
});
