'use client';

import { Camera, EyeOff, Info, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { secundario } from '@/components/cobros/comun';
import { Opcion } from '@/components/denuncias/opcion';
import { ConfirmarAccion } from '@/components/moderacion/confirmar-accion';
import { FotoPerfil } from '@/components/ui/foto-perfil';
import { fechaCorta } from '@/lib/admin/textos';
import { fechaBolivia } from '@/lib/fechas';
import type { Accion } from '@/lib/moderacion/acciones';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { nombreCorto } from './comun';
import type { Ficha } from './cuentas';

export type Calificacion = {
  id: string; puntaje: number; comentario: string | null; autor: { id: string; nombre: string | null }; titulo: string; creado_en: string;
  oculta: { alcance: 'comentario' | 'toda'; motivo: string; por: string | null; en: string } | null;
};
export type Recibidas = { promedio: number | null; total: number; calificaciones: Calificacion[] };

type Dialogo =
  | { tipo: 'foto' | 'nombre' | 'ocultarTienda' | 'mostrarTienda' }
  | { tipo: 'ocultar' | 'mostrar'; c: Calificacion };

const chico = `${secundario} !w-auto shrink-0`;
const dia = (iso: string) => fechaBolivia(iso, { day: 'numeric', month: 'long' });
const autor = (c: Calificacion) => c.autor.nombre || 'Alguien';

function Renglon({ children, boton }: { children: ReactNode; boton?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-t border-remata-line py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      {boton}
    </div>
  );
}

function FotoQuitada({ ruta }: { ruta: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  async function ver() {
    setError('');
    const pedido = await createBrowserSupabaseClient()?.storage.from('fotos-retiradas').createSignedUrl(ruta, 60)
      .catch(() => null);
    if (pedido?.data) setUrl(pedido.data.signedUrl);
    else setError('No pudimos abrir la foto. Intentá de nuevo.');
  }

  return (
    <>
      <button type="button" className="min-h-11 w-max text-sm font-bold underline" onClick={() => void ver()}>Ver foto quitada</button>
      {url && <img src={url} alt="Foto quitada" className="max-h-60 w-max max-w-full rounded-xl" />}
      {error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
    </>
  );
}

// La base devuelve el nombre entero: la primera palabra se propone como nombre y el resto como apellido.
const partes = (completo: string) => {
  const [primero = '', ...resto] = completo.trim().split(/\s+/);
  return { nombre: primero, apellido: resto.join(' ') };
};

export function PerfilPublico({ cuenta: c, nombre, calificaciones, puede, yo, onAbrir, onHecho }: {
  cuenta: Ficha['cuenta']; nombre: string; calificaciones?: Recibidas | null;
  /** False si la base no deja actuar sobre esta persona. */
  puede: boolean; yo?: string;
  onAbrir(): void; onHecho(texto: string): void;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<Dialogo | null>(null);
  const [escrito, setEscrito] = useState(() => partes(c.nombre));
  const [alcance, setAlcance] = useState<'comentario' | 'toda'>('comentario');
  const corto = nombreCorto(nombre);
  const t = c.tienda;

  const abrir = (dialogo: Dialogo) => {
    onAbrir();
    if (dialogo.tipo === 'nombre') setEscrito(partes(c.nombre));
    if (dialogo.tipo === 'ocultar') setAlcance(dialogo.c.comentario ? 'comentario' : 'toda');
    setAbierto(dialogo);
  };
  const boton = (texto: string, dialogo: Dialogo, etiqueta: string, Icono?: typeof EyeOff) => (
    <button type="button" className={chico} aria-label={etiqueta} onClick={() => abrir(dialogo)}>
      {Icono && <Icono size={16} aria-hidden="true" />}{texto}
    </button>
  );
  const dialogo = (props: {
    titulo: string; intro?: string; si: string; hecho: string; ayuda: string; accion: Accion | (() => Accion | string);
    motivoOpcional?: boolean; children?: ReactNode;
  }) => {
    const { accion, hecho, ...resto } = props;
    return (
      <ConfirmarAccion {...resto} quien={corto} volverAlFinal
        pedir={typeof accion === 'function' ? accion : () => accion}
        onCerrar={() => setAbierto(null)} onRefrescar={() => router.refresh()}
        onHecho={(data) => {
          setAbierto(null);
          onHecho(data.perdio_verificacion ? `${hecho} Perdió «Verificado».` : hecho);
        }} />
    );
  };

  function elDialogo() {
    if (!abierto) return null;
    switch (abierto.tipo) {
      case 'foto':
        return dialogo({
          titulo: `¿Quitar la foto de ${corto}?`, intro: 'Se ven sus iniciales. No puede subir otra por 7 días.',
          ayuda: `${corto} va a leer esto tal cual.`, si: 'Quitar la foto', hecho: 'Quitamos la foto.',
          accion: { tipo: 'quitarFoto', id: c.id },
        });
      case 'nombre':
        return dialogo({
          titulo: 'Corregir el nombre', ayuda: `${corto} va a leer esto tal cual.`, si: 'Guardar el nombre', hecho: 'Corregimos el nombre.',
          accion: () => {
            const datos = { p_nombre: escrito.nombre.trim(), p_apellido: escrito.apellido.trim() };
            if (!datos.p_nombre || !datos.p_apellido) return 'Completá el nombre y el apellido.';
            return { tipo: 'corregirNombre', id: c.id, datos };
          },
          children: (
            <>
              {(['nombre', 'apellido'] as const).map((campo) => (
                <label key={campo} className="flex flex-col gap-1.5 font-bold">
                  {campo === 'nombre' ? 'Nombre' : 'Apellido'}
                  <input value={escrito[campo]} maxLength={40} onChange={(e) => setEscrito({ ...escrito, [campo]: e.target.value })}
                    className="min-h-11 w-full rounded-2xl border border-remata-control-outline px-3 font-normal" />
                </label>
              ))}
              {c.verificada && (
                <p className="flex gap-2 rounded-2xl bg-remata-surface-soft p-3 text-sm">
                  <Info size={18} aria-hidden="true" className="shrink-0" />
                  Está verificada con su carnet. Al cambiar el nombre pierde «Verificado» y tiene que volver a pedirlo.
                </p>
              )}
            </>
          ),
        });
      case 'ocultarTienda':
        return dialogo({
          titulo: `¿Ocultar la tienda de ${corto}?`, intro: 'Nadie puede abrir su página.',
          ayuda: `${corto} va a leer esto tal cual.`, si: 'Ocultar la tienda', hecho: 'Ocultamos la tienda.',
          accion: { tipo: 'ocultarTienda', id: c.id },
          children: (
            <p className="flex gap-2 rounded-2xl bg-remata-surface-soft p-3 text-sm">
              <Info size={18} aria-hidden="true" className="shrink-0" />Sus subastas y lives siguen. Para frenarlos, ponela en revisión.
            </p>
          ),
        });
      case 'mostrarTienda':
        return dialogo({
          titulo: `¿Volver a mostrar la tienda de ${corto}?`, intro: 'Cualquiera va a poder abrir su página.',
          ayuda: 'Queda en el historial.', si: 'Volver a mostrar', hecho: 'La tienda vuelve a verse.',
          motivoOpcional: true, accion: { tipo: 'mostrarTienda', id: c.id },
        });
      case 'ocultar': {
        const quien = nombreCorto(autor(abierto.c));
        return dialogo({
          titulo: `Calificación de ${quien}`, ayuda: `${quien} va a leer esto. ${corto} no recibe aviso.`,
          si: alcance === 'comentario' ? 'Ocultar el comentario' : 'Ocultar la calificación',
          hecho: alcance === 'comentario' ? 'Ocultamos el comentario.' : 'Ocultamos la calificación.',
          accion: { tipo: 'ocultarCalificacion', id: abierto.c.id, datos: { p_alcance: alcance } },
          children: (
            <>
              {abierto.c.comentario && <p className="rounded-2xl bg-remata-surface-muted p-3">“{abierto.c.comentario}”</p>}
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 font-bold">¿Qué ocultamos?</legend>
                <Opcion grupo="alcance" titulo="Solo el comentario" detalle="Las estrellas siguen contando"
                  elegida={alcance === 'comentario'} disabled={!abierto.c.comentario} onElegir={() => setAlcance('comentario')} />
                <Opcion grupo="alcance" titulo="Toda la calificación" detalle={`No cuenta en el promedio de ${corto}`}
                  elegida={alcance === 'toda'} onElegir={() => setAlcance('toda')} />
              </fieldset>
            </>
          ),
        });
      }
      case 'mostrar':
        return dialogo({
          titulo: `¿Volver a mostrar la calificación de ${nombreCorto(autor(abierto.c))}?`, ayuda: 'Queda en el historial.',
          si: 'Mostrar', hecho: 'La calificación vuelve a verse.', motivoOpcional: true,
          accion: { tipo: 'mostrarCalificacion', id: abierto.c.id },
        });
    }
  }

  return (
    <>
      <section aria-labelledby="lo-que-ven" className="rounded-2xl border border-remata-line p-3">
        <h3 id="lo-que-ven" className="pb-2 font-bold">Lo que ven los demás</h3>
        <Renglon boton={puede && c.foto ? boton('Quitar', { tipo: 'foto' }, 'Quitar la foto', Camera) : undefined}>
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-remata-surface-soft font-bold">
              <FotoPerfil ruta={c.foto}>{nombre.charAt(0).toUpperCase()}</FotoPerfil>
            </span>
            <div>
              <b>Foto de perfil</b>
              {!c.foto && <p className="text-sm text-remata-secondary">Sin foto</p>}
              {c.foto_bloqueada_hasta && <p className="text-sm text-remata-secondary">No puede subir otra hasta el {dia(c.foto_bloqueada_hasta)}</p>}
            </div>
          </div>
          {c.fotos_retiradas?.map((f) => (
            <div key={f.ruta_copia} className="flex flex-col text-sm">
              <span className="text-remata-secondary">Quitada el {fechaCorta(f.en)}{f.por && ` · ${f.por}`} · “{f.motivo}”</span>
              {f.copiada && <FotoQuitada ruta={f.ruta_copia} />}
            </div>
          ))}
        </Renglon>
        <Renglon boton={puede ? boton('Corregir', { tipo: 'nombre' }, 'Corregir el nombre', Pencil) : undefined}>
          <b>Nombre</b>
          <p>{nombre}</p>
          {c.nombre_bloqueado_hasta && <p className="text-sm text-remata-secondary">Corregido: no puede cambiarlo hasta el {dia(c.nombre_bloqueado_hasta)}</p>}
        </Renglon>
        <Renglon boton={puede && t ? (
          <div className="flex flex-col items-end gap-2">
            {t.oculta_en && boton('Volver a mostrar', { tipo: 'mostrarTienda' }, 'Volver a mostrar la tienda')}
            {(!t.oculta_en || t.por_revisar) && boton('Ocultar', { tipo: 'ocultarTienda' }, 'Ocultar la tienda', EyeOff)}
          </div>
        ) : undefined}>
          <b>Tienda</b>
          {!t ? <p className="text-sm text-remata-secondary">No tiene tienda</p> : (
            <>
              <p>remata.bo/tiendas/{t.slug}</p>
              {t.oculta_en && (
                <>
                  <p className="text-sm font-bold text-remata-red-live">{t.por_revisar ? 'Cambió la dirección: por revisar' : 'Oculta'}</p>
                  {t.por_revisar && t.slug_anterior && <p className="text-sm text-remata-secondary">Antes: /tiendas/{t.slug_anterior}</p>}
                  <p className="text-sm text-remata-secondary">“{t.motivo}”{t.por && ` · ${t.por}`}</p>
                </>
              )}
            </>
          )}
        </Renglon>
      </section>

      {calificaciones !== undefined && (
        <section aria-labelledby="calificaciones-recibidas" className="rounded-2xl border border-remata-line p-3">
          <h3 id="calificaciones-recibidas" className="font-bold">Calificaciones recibidas</h3>
          {!calificaciones ? <p role="alert">No pudimos cargar las calificaciones. Volvé a cargar la página.</p> : (
            <>
              <p className="pb-2 text-sm text-remata-secondary">
                {calificaciones.total
                  ? `${String(calificaciones.promedio).replace('.', ',')} de 5 · ${calificaciones.total} ${calificaciones.total === 1 ? 'calificación' : 'calificaciones'}`
                  : 'Sin calificaciones que cuenten.'}
              </p>
              {calificaciones.calificaciones.map((cal) => {
                const quien = autor(cal);
                return (
                  <Renglon key={cal.id} boton={cal.autor.id === yo ? undefined
                    : cal.oculta ? boton('Mostrar', { tipo: 'mostrar', c: cal }, `Mostrar la calificación de ${quien}`)
                      : boton('Ocultar', { tipo: 'ocultar', c: cal }, `Ocultar la calificación de ${quien}`, EyeOff)}>
                    <b>{quien} <span className="font-normal">· {cal.puntaje} de 5</span></b>
                    {cal.oculta ? (
                      <>
                        <p>{cal.oculta.alcance === 'toda' ? 'Calificación oculta por Remata' : 'Comentario oculto por Remata'}</p>
                        <p className="text-sm text-remata-secondary">“{cal.oculta.motivo}”{cal.oculta.por && ` · ${cal.oculta.por}`}</p>
                      </>
                    ) : cal.comentario && <p>“{cal.comentario}”</p>}
                    <p className="text-sm text-remata-secondary">{cal.titulo} · {fechaCorta(cal.creado_en)}</p>
                  </Renglon>
                );
              })}
            </>
          )}
        </section>
      )}
      {elDialogo()}
    </>
  );
}
