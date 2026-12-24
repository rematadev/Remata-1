import { describe, expect, it } from 'vitest';
import { clasificarFalloCamara, restricciones } from './camara';

const error = (name: string) => Object.assign(new Error('x'), { name });

describe('cámara y micrófono', () => {
  it.each([
    ['NotAllowedError', 'permiso'],
    ['SecurityError', 'permiso'],
    ['NotFoundError', 'sin_dispositivo'],
    ['OverconstrainedError', 'sin_dispositivo'],
    ['NotReadableError', 'ocupada'],
    ['AbortError', 'otro'],
  ])('%s se explica como %s', (name, esperado) => {
    expect(clasificarFalloCamara(error(name))).toBe(esperado);
  });

  it('pide vertical con la cámara frontal por defecto', () => {
    expect(restricciones()).toEqual({
      video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 852 } },
      audio: true,
    });
  });

  it('respeta los dispositivos elegidos', () => {
    expect(restricciones({ camaraId: 'c2', microfonoId: 'm2' })).toEqual({
      video: { deviceId: { exact: 'c2' }, width: { ideal: 480 }, height: { ideal: 852 } },
      audio: { deviceId: { exact: 'm2' } },
    });
  });
});
