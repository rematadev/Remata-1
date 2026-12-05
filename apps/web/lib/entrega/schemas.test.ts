import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearFormularioEntregaSchema, horarioLocalAIso, proponerEntregaSchema } from './schemas';

const ORDEN_ID = '00000000-0000-0000-0000-000000000301';
const AHORA = new Date('2026-12-05T12:00:00.000Z');

function primerMensaje(resultado: { success: boolean; error?: { issues: { message: string }[] } }): string | undefined {
  return resultado.error?.issues[0]?.message;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('proponerEntregaSchema (servidor)', () => {
  const base = {
    ordenId: ORDEN_ID,
    subastaId: 'sub-1',
    modalidad: 'delivery',
    direccion: '  Av. Banzer 123  ',
    horario: '2026-12-06T15:00:00.000Z',
  };

  it('acepta una propuesta de delivery válida y recorta la dirección', () => {
    const resultado = proponerEntregaSchema.safeParse(base);
    expect(resultado.success).toBe(true);
    expect(resultado.data?.direccion).toBe('Av. Banzer 123');
  });

  it('acepta una contrapropuesta sin modalidad ni dirección (vendedor)', () => {
    const resultado = proponerEntregaSchema.safeParse({ ordenId: ORDEN_ID, subastaId: 'sub-1', horario: '2026-12-06T15:00:00-04:00' });
    expect(resultado.success).toBe(true);
  });

  it('rechaza un id de orden inválido', () => {
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, ordenId: 'abc' }))).toBe('Orden inválida.');
  });

  it('rechaza delivery sin dirección', () => {
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, direccion: '   ' }))).toBe('Ingresá la dirección de entrega.');
  });

  it('rechaza un horario que no es fecha ISO', () => {
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, horario: 'mañana' }))).toBe('Elegí una fecha y hora válidas.');
  });

  it('rechaza un horario en el pasado o igual a ahora', () => {
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, horario: '2026-12-05T11:59:00.000Z' }))).toBe('El horario tiene que ser en el futuro.');
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, horario: AHORA.toISOString() }))).toBe('El horario tiene que ser en el futuro.');
  });

  it('rechaza una modalidad desconocida', () => {
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, modalidad: 'dron' }))).toBe('Elegí delivery o pickup.');
  });

  it('rechaza una dirección de más de 300 caracteres', () => {
    expect(primerMensaje(proponerEntregaSchema.safeParse({ ...base, direccion: 'x'.repeat(301) }))).toBe('La dirección no puede pasar de 300 caracteres.');
  });
});

describe('crearFormularioEntregaSchema (formulario)', () => {
  const futuro = '2026-12-07T10:30';

  it('el comprador tiene que elegir modalidad', () => {
    const schema = crearFormularioEntregaSchema(true);
    expect(primerMensaje(schema.safeParse({ modalidad: '', direccion: '', horario: futuro }))).toBe('Elegí delivery o pickup.');
  });

  it('el comprador necesita dirección para delivery pero no para pickup', () => {
    const schema = crearFormularioEntregaSchema(true);
    expect(primerMensaje(schema.safeParse({ modalidad: 'delivery', direccion: ' ', horario: futuro }))).toBe('Ingresá la dirección de entrega.');
    expect(schema.safeParse({ modalidad: 'pickup', direccion: '', horario: futuro }).success).toBe(true);
  });

  it('el vendedor solo necesita fecha y hora', () => {
    const schema = crearFormularioEntregaSchema(false);
    expect(schema.safeParse({ modalidad: '', direccion: '', horario: futuro }).success).toBe(true);
  });

  it('rechaza fecha vacía o en el pasado', () => {
    const schema = crearFormularioEntregaSchema(false);
    expect(primerMensaje(schema.safeParse({ modalidad: '', direccion: '', horario: '' }))).toBe('Elegí una fecha y hora válidas.');
    expect(primerMensaje(schema.safeParse({ modalidad: '', direccion: '', horario: '2026-12-01T10:00' }))).toBe('El horario tiene que ser en el futuro.');
  });
});

describe('horarioLocalAIso', () => {
  it('convierte datetime-local a ISO con el mismo instante', () => {
    const iso = horarioLocalAIso('2026-12-07T10:30');
    expect(iso).not.toBeNull();
    expect(new Date(iso ?? '').getTime()).toBe(new Date('2026-12-07T10:30').getTime());
    expect(iso).toMatch(/Z$/);
  });

  it('devuelve null para valores inválidos', () => {
    expect(horarioLocalAIso('')).toBeNull();
    expect(horarioLocalAIso('no-es-fecha')).toBeNull();
  });
});
