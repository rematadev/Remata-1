// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { procesarFotosRetiradas } from './retiradas';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));

type Fila = { id: string; bucket: string; ruta: string; ruta_copia: string; borrar_publica: boolean };
const fila = (n: number, borrar = true): Fila =>
  ({ id: `f${n}`, bucket: 'fotos-perfil', ruta: `foto-${n}.jpg`, ruta_copia: `f${n}/foto-${n}.jpg`, borrar_publica: borrar });

let pendientes: Fila[];
let vencidas: { id: string; ruta_copia: string }[];
let objetos: Record<string, Set<string>>;
let fallos: Set<string>;
let confirmadas: string[];
let registros: string[];

const cliente = {
  async rpc(fn: string, args: { p_limite?: number; p_id?: string }) {
    if (fallos.has(fn)) return { data: null, error: { message: 'x' } };
    if (fn === 'tomar_fotos_retiradas') return { data: pendientes.slice(0, args.p_limite), error: null };
    if (fn === 'fotos_retiradas_vencidas') return { data: vencidas.slice(0, args.p_limite), error: null };
    confirmadas.push(`${fn} ${args.p_id}`);
    pendientes = pendientes.filter((f) => f.id !== args.p_id);
    vencidas = vencidas.filter((f) => f.id !== args.p_id);
    return { data: { ok: true }, error: null };
  },
  storage: {
    from: (bucket: string) => ({
      async download(ruta: string) {
        if (fallos.has(`download ${ruta}`) || !objetos[bucket].has(ruta)) return { data: null, error: { message: ruta } };
        return { data: new Blob(['x'], { type: 'image/jpeg' }), error: null };
      },
      async upload(ruta: string) {
        if (fallos.has(`upload ${ruta}`)) return { error: { message: ruta } };
        objetos[bucket].add(ruta);
        return { error: null };
      },
      async remove(rutas: string[]) {
        if (fallos.has(`remove ${bucket}`)) return { error: { message: 'x' } };
        rutas.forEach((r) => objetos[bucket].delete(r));
        return { error: null };
      },
      async list(carpeta: string, { search }: { search: string }) {
        if (fallos.has('list')) return { data: null, error: { message: 'x' } };
        const hay = objetos[bucket].has(carpeta ? `${carpeta}/${search}` : search);
        return { data: hay ? [{ name: search }] : [], error: null };
      },
    }),
  },
};

const cargar = (filas: Fila[], enPublico = filas.map((f) => f.ruta)) => {
  pendientes = filas;
  objetos = { 'fotos-perfil': new Set(enPublico), 'fotos-retiradas': new Set() };
};

beforeEach(() => {
  vencidas = [];
  cargar([fila(1), fila(2, false)]);
  fallos = new Set();
  confirmadas = [];
  registros = [];
  mocks.admin.mockReturnValue(cliente);
  vi.spyOn(console, 'error').mockImplementation((m: unknown) => void registros.push(String(m)));
});
afterEach(() => vi.restoreAllMocks());

it('copia, borra la pública solo si corresponde y confirma', async () => {
  expect(await procesarFotosRetiradas()).toEqual({ copiadas: 2, sinArchivo: 0, vencidas: 0, falla: false });
  expect([...objetos['fotos-retiradas']]).toEqual(['f1/foto-1.jpg', 'f2/foto-2.jpg']);
  expect([...objetos['fotos-perfil']]).toEqual(['foto-2.jpg']);
  expect(confirmadas).toEqual(['confirmar_foto_retirada f1', 'confirmar_foto_retirada f2']);
});

it.each(['upload f1/foto-1.jpg', 'download foto-1.jpg'])('si falla %s no confirma esa y sigue con las otras', async (que) => {
  fallos.add(que);
  expect(await procesarFotosRetiradas()).toMatchObject({ copiadas: 1, falla: true });
  expect(confirmadas).toEqual(['confirmar_foto_retirada f2']);
  expect(objetos['fotos-perfil'].has('foto-1.jpg')).toBe(true);
  expect(registros.join()).not.toContain('.jpg');
});

it('si no borra la pública no confirma', async () => {
  fallos.add('remove fotos-perfil');
  expect(await procesarFotosRetiradas()).toMatchObject({ copiadas: 1, falla: true });
  expect(confirmadas).toEqual(['confirmar_foto_retirada f2']);
});

it('sin la pública pero con la copia, confirma', async () => {
  cargar([fila(1)], []);
  objetos['fotos-retiradas'].add('f1/foto-1.jpg');
  expect(await procesarFotosRetiradas()).toMatchObject({ copiadas: 1, sinArchivo: 0, falla: false });
  expect(confirmadas).toEqual(['confirmar_foto_retirada f1']);
});

it('sin ninguna de las dos lo registra y la da por hecha', async () => {
  cargar([fila(1)], []);
  expect(await procesarFotosRetiradas()).toMatchObject({ copiadas: 0, sinArchivo: 1, falla: false });
  expect(confirmadas).toEqual(['confirmar_foto_retirada f1']);
  expect(registros).toHaveLength(1);
});

it('si no puede saber si está, no confirma', async () => {
  cargar([fila(1)], []);
  fallos.add('list');
  expect(await procesarFotosRetiradas()).toMatchObject({ falla: true });
  expect(confirmadas).toEqual([]);
});

it('borra las copias vencidas y confirma', async () => {
  cargar([]);
  vencidas = [{ id: 'v1', ruta_copia: 'v1/a.jpg' }];
  objetos['fotos-retiradas'].add('v1/a.jpg');
  expect(await procesarFotosRetiradas()).toEqual({ copiadas: 0, sinArchivo: 0, vencidas: 1, falla: false });
  expect(objetos['fotos-retiradas'].size).toBe(0);
  expect(confirmadas).toEqual(['confirmar_foto_retirada_borrada v1']);
});

it('va de a lotes chicos hasta vaciar', async () => {
  cargar(Array.from({ length: 25 }, (_, i) => fila(i)));
  expect(await procesarFotosRetiradas()).toMatchObject({ copiadas: 25, falla: false });
});
