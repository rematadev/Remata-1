import { afterEach, describe, expect, it, vi } from 'vitest';
import { vendedoresEnvioGratis } from './gratis';

afterEach(() => vi.restoreAllMocks());

describe('vendedoresEnvioGratis', () => {
	it('quita repetidos y devuelve los que lo ofrecen', async () => {
		const rpc = vi.fn(async () => ({ data: ['b'], error: null }));
		expect(await vendedoresEnvioGratis({ rpc }, ['a', 'b', 'a'])).toEqual(new Set(['b']));
		expect(rpc.mock.calls).toEqual([['vendedores_envio_gratis', { p_vendedores: ['a', 'b'] }]]);
	});

	it('no llama con la lista vacía', async () => {
		const rpc = vi.fn();
		expect(await vendedoresEnvioGratis({ rpc }, [])).toEqual(new Set());
		expect(rpc).not.toHaveBeenCalled();
	});

	it('parte en tandas de 200', async () => {
		const ids = Array.from({ length: 401 }, (_, i) => `v${i}`);
		const rpc = vi.fn(async (_f: string, a: { p_vendedores: string[] }) => ({ data: a.p_vendedores.slice(0, 1), error: null }));
		expect(await vendedoresEnvioGratis({ rpc }, ids)).toEqual(new Set(['v0', 'v200', 'v400']));
		expect(rpc.mock.calls.map((c) => c[1].p_vendedores.length)).toEqual([200, 200, 1]);
	});

	it.each([
		['error de la base', async () => ({ data: null, error: { message: 'x' } })],
		['sin red', async () => { throw new Error('red'); }],
		['respuesta rara', async () => ({ data: { ok: true }, error: null })],
	])('ante %s devuelve un conjunto vacío', async (_nombre, rpc) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await vendedoresEnvioGratis({ rpc }, ['a'])).toEqual(new Set());
	});
});
