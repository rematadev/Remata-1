import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmarEntregaSchema, crearFormularioEntregaSchema, horarioLocalAIso, proponerEntregaSchema } from './schemas';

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

describe('crearFormularioEntregaSchema (hora de Bolivia)', () => {
  // AHORA = 2026-12-05T12:00Z = 08:00 en Bolivia (UTC-4).
  const zonaOriginal = process.env.TZ;

  afterEach(() => {
    if (zonaOriginal === undefined) delete process.env.TZ;
    else process.env.TZ = zonaOriginal;
  });

  it('interpreta el horario como hora de Bolivia aunque el entorno esté en otra zona', () => {
    process.env.TZ = 'Asia/Tokyo';
    const schema = crearFormularioEntregaSchema(false);
    expect(schema.safeParse({ modalidad: '', direccion: '', horario: '2026-12-05T08:01' }).success).toBe(true);
    expect(primerMensaje(schema.safeParse({ modalidad: '', direccion: '', horario: '2026-12-05T08:00' }))).toBe('El horario tiene que ser en el futuro.');
  });

  it('rechaza un horario que ya pasó en Bolivia aunque en la zona del entorno sea futuro', () => {
    // 07:30 en Honolulu (UTC-10) sería 17:30Z; en Bolivia es 11:30Z, antes de AHORA.
    process.env.TZ = 'Pacific/Honolulu';
    const schema = crearFormularioEntregaSchema(false);
    expect(primerMensaje(schema.safeParse({ modalidad: '', direccion: '', horario: '2026-12-05T07:30' }))).toBe('El horario tiene que ser en el futuro.');
  });
});

describe('horarioLocalAIso', () => {
  const zonaOriginal = process.env.TZ;

  afterEach(() => {
    if (zonaOriginal === undefined) delete process.env.TZ;
    else process.env.TZ = zonaOriginal;
  });

  it('interpreta datetime-local como hora de Bolivia (UTC-4)', () => {
    expect(horarioLocalAIso('2027-01-15T10:30')).toBe('2027-01-15T14:30:00.000Z');
    expect(horarioLocalAIso('2026-12-31T22:15')).toBe('2027-01-01T02:15:00.000Z');
    expect(horarioLocalAIso('2027-01-15T10:30:45')).toBe('2027-01-15T14:30:45.000Z');
  });

  it('da el mismo instante sin importar la zona horaria del entorno', () => {
    for (const zona of ['UTC', 'Asia/Tokyo', 'America/New_York', 'Europe/Madrid']) {
      process.env.TZ = zona;
      expect(horarioLocalAIso('2027-01-15T10:30')).toBe('2027-01-15T14:30:00.000Z');
      expect(horarioLocalAIso('2027-07-15T10:30')).toBe('2027-07-15T14:30:00.000Z');
    }
  });

  it('devuelve null para valores vacíos o inválidos', () => {
    expect(horarioLocalAIso('')).toBeNull();
    expect(horarioLocalAIso('no-es-fecha')).toBeNull();
    expect(horarioLocalAIso('2027-02-30T10:00')).toBeNull();
    expect(horarioLocalAIso('2027-01-15T25:00')).toBeNull();
    expect(horarioLocalAIso('2027-01-15T10:30:00.000Z')).toBeNull();
  });
});

describe('confirmarEntregaSchema', () => {
  it('exige la revisión de la propuesta vista como entero positivo', () => {
    expect(confirmarEntregaSchema.safeParse({ ordenId: ORDEN_ID, subastaId: 'sub-1', revision: '3' }).data?.revision).toBe(3);
    for (const revision of [undefined, '0', '1.5', 'x']) {
      expect(confirmarEntregaSchema.safeParse({ ordenId: ORDEN_ID, subastaId: 'sub-1', revision }).success).toBe(false);
    }
  });
});
