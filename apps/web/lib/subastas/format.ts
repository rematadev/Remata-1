/**
 * Formatea precio en bolivianos: Bs 150
 */
export function formatPrecio(monto: number, moneda = 'BOB'): string {
  if (moneda === 'BOB') {
    return `Bs ${monto.toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }

  return `${monto} ${moneda}`;
}

/**
 * Como formatPrecio pero conserva centavos cuando el monto los tiene
 * (comisión guardada en ordenes.comision): Bs 52,50 — enteros quedan Bs 147.
 */
export function formatPrecioCentavos(monto: number, moneda = 'BOB'): string {
  if (moneda === 'BOB' && !Number.isInteger(monto)) {
    return `Bs ${monto.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  return formatPrecio(monto, moneda);
}

/**
 * Calcula tiempo restante legible: "2h 15m", "45m", "3m 20s", "Terminó"
 */
export function tiempoRestante(finalizaEn: string): string {
  const ahora = Date.now();
  const fin = new Date(finalizaEn).getTime();
  const diff = fin - ahora;

  if (diff <= 0) {
    return 'Terminó';
  }

  const segundos = Math.floor(diff / 1000);
  const minutos = Math.floor(segundos / 60);
  const horas = Math.floor(minutos / 60);
  const dias = Math.floor(horas / 24);

  if (dias > 0) {
    return `${dias}d ${horas % 24}h`;
  }

  if (horas > 0) {
    return `${horas}h ${minutos % 60}m`;
  }

  if (minutos > 0) {
    return `${minutos}m ${segundos % 60}s`;
  }

  return `${segundos}s`;
}

/**
 * Determina si la subasta está en "zona caliente" (últimos 5 minutos)
 */
export function esZonaCaliente(finalizaEn: string): boolean {
  const diff = new Date(finalizaEn).getTime() - Date.now();
  return diff > 0 && diff <= 5 * 60 * 1000;
}

/**
 * Determina urgencia visual: 'critica' | 'alta' | 'normal'
 */
export function nivelUrgencia(finalizaEn: string): 'critica' | 'alta' | 'normal' {
  const diff = new Date(finalizaEn).getTime() - Date.now();

  if (diff <= 0) return 'normal';
  if (diff <= 2 * 60 * 1000) return 'critica';
  if (diff <= 10 * 60 * 1000) return 'alta';
  return 'normal';
}
