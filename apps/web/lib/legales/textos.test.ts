import { describe, expect, it } from 'vitest';
import { PRIVACIDAD, seccionesVisibles } from './textos';

const texto = (pagos: boolean) => seccionesVisibles(PRIVACIDAD, pagos).flatMap((s) => s.parrafos).join(' ');

describe('privacidad de la verificación', () => {
  it.each([true, false])('se explica con los pagos en %s', (pagos) => {
    const visible = texto(pagos);
    for (const dato of ['anverso', 'reverso', 'selfie', 'solo las ve el personal de Remata', '24 horas', 'cancelás', 'suspende', 'huella', 'si tu cuenta está verificada']) {
      expect(visible).toContain(dato);
    }
    expect(visible).not.toMatch(/anónim/i);
  });

  it('las fotos para revisar un QR siguen siendo solo de los pagos', () => {
    expect(texto(true)).toContain('QR que está a nombre de otra persona');
    expect(texto(false)).not.toContain('QR que está a nombre de otra persona');
  });
});
