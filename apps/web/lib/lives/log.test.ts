// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registrarError } from './log';
import { LiveVideoError } from './video/types';

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

const registrado = (error: unknown) => {
  registrarError('x', error);
  return vi.mocked(console.error).mock.lastCall;
};

describe('registrarError', () => {
  it.each(['42501', '23505', 'P0001', 'PGRST116'])('de un error de base registra el código %s y nada más', (code) => {
    const error = { code, message: 'usuario 71234567', details: 'sk_secreta', hint: 'h' };
    expect(registrado(error)).toEqual(['[lives] x:', `Error ${code}`]);
  });

  it.each(['', 'ECONNRESET', 'sk_secreta', 42501, undefined])('ignora un código que no es de la base (%o)', (code) => {
    expect(registrado({ code, message: 'secreto' })).toEqual(['[lives] x:', 'Error']);
  });

  it('conserva el mensaje propio y el nombre ajeno', () => {
    expect(registrado(new LiveVideoError('IVS: falló.'))).toEqual(['[lives] x:', 'IVS: falló.']);
    expect(registrado(new TypeError('arn:aws:secreto'))).toEqual(['[lives] x:', 'TypeError']);
  });
});
