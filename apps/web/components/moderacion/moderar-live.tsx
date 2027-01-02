'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { consultar, type Accion } from '@/lib/moderacion/acciones';
import type { Live, Mensaje } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';
import { ConfirmarAccion } from './confirmar-accion';
import { BotonEquipo, MenuModerar, type Opcion } from './menu-moderar';
import { SilenciarChat } from './silenciar-chat';

type Que = 'mensaje' | 'silenciar' | 'sacar' | 'cortar';

const OPCIONES: Opcion<Que>[] = [
  { clave: 'mensaje', titulo: 'Ocultar un mensaje', detalle: 'Del chat de este live' },
  { clave: 'silenciar', titulo: 'Silenciar a alguien', detalle: 'No puede escribir por un tiempo' },
  { clave: 'sacar', titulo: 'Sacar un producto', detalle: 'Deja de ofrecerse en este live' },
  { clave: 'cortar', titulo: 'Cortar el live', detalle: 'Se apaga la transmisión para todos', grave: true },
];

type Eleccion = { id: string; titulo: string; detalle: string };

function Elegir({ opciones, elegido, onElegir, vacio }: {
  opciones: Eleccion[]; elegido: string; onElegir(id: string): void; vacio: string;
}) {
  if (!opciones.length) return <p>{vacio}</p>;
  return (
    <fieldset className="flex max-h-56 flex-col gap-2 overflow-y-auto">
      <legend className="sr-only">Elegí uno</legend>
      {opciones.map((o) => (
        <label key={o.id} className="flex min-h-11 shrink-0 cursor-pointer items-start gap-3 rounded-2xl border border-remata-line px-3 py-2 has-checked:border-remata-accent has-checked:bg-remata-surface-muted">
          <input type="radio" name="eleccion" className="mt-1 size-5 shrink-0 accent-remata-accent" checked={elegido === o.id} onChange={() => onElegir(o.id)} />
          <span><b className="block">{o.titulo}</b><span className="text-sm text-remata-secondary">{o.detalle}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

function Dialogos({ que, live, mensajes, onCerrar, onHecho, onRefrescar }: {
  que: Exclude<Que, 'silenciar'>; live: Live; mensajes: Mensaje[]; onCerrar(): void; onHecho(texto: string): void; onRefrescar(): void;
}) {
  const [elegido, setElegido] = useState('');
  // Lo que había al abrir: la lista no se mueve mientras se elige.
  const [recientes] = useState(() => mensajes.slice(-20).reverse());
  const nombre = live.vendedorNombre.split(' ')[0];
  const comunes = { onCerrar, onRefrescar };
  const conElegido = (tipo: Accion['tipo'], falta: string) => () => (elegido ? { tipo, id: elegido } : falta);

  if (que === 'mensaje') {
    return (
      <ConfirmarAccion {...comunes} titulo="Ocultar un mensaje" intro="Tocá el que querés ocultar." quien="Quien lo escribió"
        si="Ocultar mensaje" pedir={conElegido('mensaje', 'Elegí un mensaje.')} onHecho={() => onHecho('Ocultamos el mensaje.')}>
        <Elegir elegido={elegido} onElegir={setElegido} vacio="No hay mensajes para ocultar."
          opciones={recientes.map((m) => ({ id: m.id, titulo: m.autorNombre, detalle: `“${m.texto}”` }))} />
      </ConfirmarAccion>
    );
  }
  if (que === 'sacar') {
    const productos = live.productos.filter((p) => p.estado !== 'reservado' && p.estado !== 'vendido');
    return (
      <ConfirmarAccion {...comunes} titulo="Sacar un producto" intro="Sale de la lista de este live." quien={nombre}
        si="Sacar producto" pedir={conElegido('sacar', 'Elegí un producto.')} onHecho={() => onHecho('Sacamos el producto.')}>
        <Elegir elegido={elegido} onElegir={setElegido} vacio="No hay productos para sacar. Lo reservado o vendido sigue."
          opciones={productos.map((p) => ({
            id: p.id, titulo: p.titulo,
            detalle: `${formatPrecio(p.precio, p.moneda)} · ${p.id === live.productoMostradoId ? 'En pantalla' : 'En espera'}`,
          }))} />
      </ConfirmarAccion>
    );
  }
  return (
    <ConfirmarAccion {...comunes} esGrave titulo={`¿Cortar el live de ${nombre}?`} intro="La transmisión termina ahora."
      consecuencias={['La transmisión termina para todos.', 'No se puede volver a abrir este live.', 'Las ventas y pagos ya hechos no se tocan.']}
      quien={nombre} si="Cortar el live" pedir={() => ({ tipo: 'cortar', id: live.id })} onHecho={() => onHecho('Cortamos el live.')} />
  );
}

/** Botón del equipo dentro del live. No tiene relación con quien modera por invitación de quien vende. */
export function ModerarLive({ live, mensajes, onCambio, className, contenedor }: {
  live: Live; mensajes: Mensaje[]; onCambio(): void; className?: string; contenedor?: string;
}) {
  const [puede, setPuede] = useState(false);
  const [abierto, setAbierto] = useState<'menu' | Que | null>(null);
  const [hecho, setHecho] = useState('');

  useEffect(() => {
    let vigente = true;
    consultar('puede_moderar_live', { p_live_id: live.id })
      .then((r) => vigente && setPuede(r === true))
      .catch(() => {});
    return () => { vigente = false; };
  }, [live.id]);

  if (!puede) return null;
  const cerrar = () => setAbierto(null);
  return (
    <div className={contenedor}>
      <BotonEquipo className={className ?? ''} onClick={() => { setHecho(''); setAbierto('menu'); }} />
      <p className="sr-only">Solo lo ve el equipo de Remata</p>
      <p role="status" className="sr-only">{hecho}</p>
      {/* Fuera del live: su texto es blanco y deslizar cambiaría de live. */}
      {abierto && createPortal(abierto === 'menu'
        ? <MenuModerar<Que> opciones={OPCIONES} onElegir={setAbierto} onCerrar={cerrar} />
        : abierto === 'silenciar'
          ? <SilenciarChat live={live} onVolver={() => setAbierto('menu')} onCerrar={cerrar} onRefrescar={onCambio}
              onHecho={(texto) => { setHecho(texto); cerrar(); }} />
          : <Dialogos que={abierto} live={live} mensajes={mensajes} onCerrar={cerrar} onRefrescar={onCambio}
              onHecho={(texto) => { setHecho(texto); cerrar(); }} />, document.body)}
    </div>
  );
}
