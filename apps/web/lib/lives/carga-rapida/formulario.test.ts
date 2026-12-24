import { describe, expect, it } from 'vitest';
import { validarFormulario } from './formulario';

const BIEN = { titulo: ' Florero de cerámica ', precio: '80', condicion: 'buen_estado', hayFoto: true };

describe('validarFormulario', () => {
  it('normaliza los datos', () => {
    expect(validarFormulario(BIEN)).toEqual({
      ok: true,
      datos: { titulo: 'Florero de cerámica', precio: 80, condicion: 'buen_estado' },
    });
    expect(validarFormulario({ ...BIEN, precio: ' 80,50 ' })).toMatchObject({ datos: { precio: 80.5 } });
  });

  it('marca cada campo en orden, con los mensajes del servidor', () => {
    expect(validarFormulario({ titulo: 'Taza', precio: '', condicion: '', hayFoto: false })).toEqual({
      ok: false,
      errores: {
        foto: 'Falta la foto del producto.',
        titulo: 'El título tiene que tener entre 5 y 120 caracteres.',
        precio: 'Ingresá un precio válido, de al menos 1.',
        condicion: 'Elegí la condición del producto.',
      },
    });
  });

  it.each(['0', '0.5', '-3', 'abc', '1e3', '0x10', '1.500', '1,500.00'])('rechaza el precio %s', (precio) => {
    expect(validarFormulario({ ...BIEN, precio })).toMatchObject({ errores: { precio: 'Ingresá un precio válido, de al menos 1.' } });
  });

  it('respeta el precio máximo', () => {
    expect(validarFormulario({ ...BIEN, precio: '999999' }).ok).toBe(true);
    expect(validarFormulario({ ...BIEN, precio: '1000000' })).toMatchObject({ errores: { precio: 'El precio no puede superar Bs 999.999.' } });
  });

  it('cuenta caracteres como el servidor', () => {
    expect(validarFormulario({ ...BIEN, titulo: '🎈'.repeat(120) }).ok).toBe(true);
    expect(validarFormulario({ ...BIEN, titulo: '🎈'.repeat(4) }).ok).toBe(false);
  });
});
