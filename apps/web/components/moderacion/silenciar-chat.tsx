'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Dialogo, nombreCorto } from '@/components/admin/comun';
import { secundario } from '@/components/cobros/comun';
import { Opcion } from '@/components/denuncias/opcion';
import { iniciales } from '@/components/lives/mensaje-chat';
import { FotoPerfil } from '@/components/ui/foto-perfil';
import type { Live } from '@/lib/lives/feed/types';
import { consultar } from '@/lib/moderacion/acciones';
import { sinEscribir } from '@/lib/moderacion/silencio';
import { ConfirmarAccion } from './confirmar-accion';

type Persona = {
  usuario_id: string; nombre: string; foto: string | null; ultimo_texto: string | null; ultimo_en: string; mensajes: number;
  silencio: { id: string; alcance: 'live' | 'todos'; hasta: string | null } | null;
};
type Alcance = 'live' | '24h' | '7d';
type Borrador = { alcance: Alcance; ocultar: boolean; motivo: string };

const ALCANCES: { clave: Alcance; titulo: string; detalle: string }[] = [
  { clave: 'live', titulo: 'Solo en este live', detalle: 'Puede escribir en los demás' },
  { clave: '24h', titulo: '24 horas', detalle: 'En todos los lives' },
  { clave: '7d', titulo: '7 días', detalle: 'En todos los lives' },
];
// Por uno más largo sí se puede reemplazar: los plazos que ya cubre no se ofrecen.
const alcancesPara = (s: Persona['silencio']) => !s ? ALCANCES
  : ALCANCES.filter((a) => a.clave !== 'live' && (!s.hasta || (a.clave === '7d' && Date.parse(s.hasta) - Date.now() < 2 * 24 * 60 * 60_000)));
const NUEVO: Borrador = { alcance: 'live', ocultar: true, motivo: '' };
const fila = 'flex min-h-14 w-full items-center gap-3 border-b border-remata-line py-2 text-left';

const yaSilenciada = (s: NonNullable<Persona['silencio']>) =>
  s.hasta ? sinEscribir(s.hasta, Date.now()).replace('No podés escribir', 'Silenciada') : 'Silenciada en este live';

export function SilenciarChat({ live, onVolver, onCerrar, onHecho, onRefrescar }: {
  live: Live; onVolver(): void; onCerrar(): void; onHecho(texto: string): void; onRefrescar(): void;
}) {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [elegida, setElegida] = useState<Persona | null>(null);
  const [borrador, setBorrador] = useState<Borrador>(NUEVO);
  // Lo escrito para cada persona queda si se vuelve a la lista.
  const borradores = useRef(new Map<string, Borrador>());
  const grupo = useId();

  const cargar = useCallback(async () => {
    setFallo(false);
    try {
      const r = (await consultar('personas_chat_admin', { p_live_id: live.id })) as { ok?: boolean; personas?: Persona[] } | null;
      if (!r?.ok || !r.personas) throw new Error('sin permiso o sin datos');
      setPersonas(r.personas);
    } catch {
      console.error('moderación: no se pudo leer quiénes escribieron');
      setFallo(true);
    }
  }, [live.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const elegir = (p: Persona) => {
    const posibles = alcancesPara(p.silencio);
    const previo = borradores.current.get(p.usuario_id) ?? NUEVO;
    const inicial = posibles.some((a) => a.clave === previo.alcance) ? previo : { ...previo, alcance: posibles[0].clave };
    borradores.current.set(p.usuario_id, inicial);
    setBorrador(inicial);
    setElegida(p);
  };
  const guardar = (cambio: Partial<Borrador>) => {
    if (!elegida) return;
    const nuevo = { ...(borradores.current.get(elegida.usuario_id) ?? NUEVO), ...cambio };
    borradores.current.set(elegida.usuario_id, nuevo);
    setBorrador(nuevo);
  };

  if (elegida) {
    const corto = nombreCorto(elegida.nombre);
    const n = elegida.mensajes;
    return (
      <ConfirmarAccion key={elegida.usuario_id} titulo={`Silenciar a ${elegida.nombre}`} quien={corto} si={`Silenciar a ${corto}`}
        ayuda={`${corto} va a leer esto tal cual.`} volverAlFinal
        motivoInicial={borrador.motivo} onMotivo={(motivo) => guardar({ motivo })}
        pedir={() => ({
          tipo: 'silenciar', id: live.id,
          datos: { p_usuario_id: elegida.usuario_id, p_alcance: borrador.alcance, p_ocultar_mensajes: n > 0 && borrador.ocultar },
        })}
        onCerrar={() => setElegida(null)} onRefrescar={() => { onRefrescar(); void cargar(); }}
        onHecho={() => onHecho(`Silenciamos a ${corto}.`)}>
        {elegida.silencio && <p className="text-sm">{yaSilenciada(elegida.silencio)}. Podés alargarlo.</p>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-bold">¿Por cuánto tiempo?</legend>
          {alcancesPara(elegida.silencio).map((a) => (
            <Opcion key={a.clave} grupo={grupo} titulo={a.titulo} detalle={a.detalle} elegida={borrador.alcance === a.clave}
              onElegir={() => guardar({ alcance: a.clave })} />
          ))}
        </fieldset>
        {n > 0 && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" className="size-5 shrink-0 accent-remata-accent" checked={borrador.ocultar}
              onChange={(e) => guardar({ ocultar: e.target.checked })} />
            {n === 1 ? 'Ocultar también su mensaje de este live' : `Ocultar también sus ${n} mensajes de este live`}
          </label>
        )}
      </ConfirmarAccion>
    );
  }

  return (
    <Dialogo titulo="¿A quién silenciamos?" onCerrar={onCerrar}>
      <p className="text-sm text-remata-secondary">Quienes escribieron en este live. Primero, lo más nuevo.</p>
      {fallo ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-sm font-semibold text-remata-red-live">No pudimos cargar la lista.</p>
          <button type="button" className={secundario} onClick={() => void cargar()}>Reintentar</button>
        </div>
      ) : !personas ? <p role="status">Cargando…</p>
        : !personas.length ? <p>Todavía no escribió nadie a quien se pueda silenciar.</p> : (
          <ul className="max-h-80 overflow-y-auto [overflow-wrap:anywhere]">
            {personas.map((p) => {
              const s = p.silencio;
              const contenido = (
                <>
                  <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-remata-surface-muted text-sm font-bold">
                    <FotoPerfil ruta={p.foto}>{iniciales(p.nombre)}</FotoPerfil>
                  </span>
                  <span className="min-w-0">
                    <b className="block">{p.nombre}</b>
                    <span className="block text-sm text-remata-secondary">
                      {s ? yaSilenciada(s)
                        : [p.ultimo_texto && `“${p.ultimo_texto}”`, `${p.mensajes} ${p.mensajes === 1 ? 'mensaje' : 'mensajes'}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={p.usuario_id}>
                  {!alcancesPara(s).length ? <div className={fila}>{contenido}</div>
                    : <button type="button" className={fila} onClick={() => elegir(p)}>{contenido}</button>}
                </li>
              );
            })}
          </ul>
        )}
      <button type="button" className={secundario} onClick={onVolver}>Volver</button>
    </Dialogo>
  );
}
