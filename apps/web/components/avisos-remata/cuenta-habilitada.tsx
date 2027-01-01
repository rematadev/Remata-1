import { leerMiApelacion } from '@/lib/apelaciones/leer';
import type { Situacion } from '@/lib/avisos-remata/leer';
import { AvisoCerrable } from './aviso-cerrable';

/** Remata volvió a habilitar la cuenta, por una apelación o no. Cerrarlo en una página lo cierra en todas. */
export async function avisoCuentaHabilitada(db: object, cuenta: Situacion['cuenta'] | undefined) {
  if (cuenta?.estado !== 'habilitada' || cuenta.accion !== 'reactivar') return null;
  // Null: nadie apeló o no se pudo leer; el aviso sale igual con su motivo.
  const aceptada = (await leerMiApelacion(db))?.apelacion?.estado === 'habilitada';
  return (
    <AvisoCerrable id={`cuenta:${cuenta.desde}`}>
      <p className="font-bold">{aceptada && 'Aceptamos tu apelación. '}Tu cuenta está habilitada otra vez.</p>
      {cuenta.motivo && <p className="text-sm [overflow-wrap:anywhere]">{aceptada ? 'Respuesta de Remata' : 'Motivo'}: “{cuenta.motivo}”</p>}
    </AvisoCerrable>
  );
}
