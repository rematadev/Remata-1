import { fechaBolivia } from '@/lib/fechas';

const dia = (fecha: string | Date) => fechaBolivia(fecha, { year: 'numeric', month: '2-digit', day: '2-digit' });

export function cuando(fecha: string, ahora: number): string {
  const hora = fechaBolivia(fecha, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (dia(fecha) === dia(new Date(ahora))) return `hoy a las ${hora}`;
  return `el ${fechaBolivia(fecha, { day: 'numeric', month: 'long' })} a las ${hora}`;
}
