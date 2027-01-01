import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exigirSeccion } from './acceso';
import type { Nivel, SeccionId } from './secciones';

const mocks = vi.hoisted(() => ({
  leer: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('./niveles', () => ({ leerNiveles: mocks.leer }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

const TODAS: SeccionId[] = ['inicio', 'cuentas', 'publicaciones', 'tags', 'cierres', 'pagos', 'identidades', 'equipo', 'historial'];
const CASOS: [string, Nivel[], SeccionId[]][] = [
  ['Dueño', ['dueno'], TODAS],
  ['Moderador', ['moderador'], ['inicio', 'cuentas', 'publicaciones', 'tags', 'cierres', 'historial']],
  ['Pagos', ['pagos'], ['inicio', 'cuentas', 'pagos', 'identidades', 'historial']],
  ['Moderador y Pagos', ['moderador', 'pagos'], TODAS.filter((s) => s !== 'equipo')],
];

beforeEach(() => vi.clearAllMocks());

describe.each(CASOS)('%s', (_nombre, niveles, permitidas) => {
  it.each(TODAS)('%s', async (seccion) => {
    mocks.leer.mockResolvedValue(niveles);
    if (permitidas.includes(seccion)) await expect(exigirSeccion(seccion)).resolves.toEqual(niveles);
    else await expect(exigirSeccion(seccion)).rejects.toThrow(/^redirect \/admin$/);
  });
});

it.each(TODAS)('sin ningún nivel, %s manda al perfil', async (seccion) => {
  mocks.leer.mockResolvedValue([]);
  await expect(exigirSeccion(seccion)).rejects.toThrow('redirect /perfil');
});

it('si no se pueden leer los niveles no deja entrar ni redirige', async () => {
  mocks.leer.mockRejectedValue(new Error('x'));
  await expect(exigirSeccion('inicio')).resolves.toBeNull();
  expect(mocks.redirect).not.toHaveBeenCalled();
});
