'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { crearCompra } from '@/lib/lives/feed/compra';
import type { Reloj } from '@/lib/lives/feed/reloj';
import { SesionPerdida, type FuenteLives, type Live, type Mensaje, type ProductoLive, type Reserva, type Respuesta } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';
import { leerSilencio } from '@/lib/moderacion/silencio';

const PAUSA_VENCER_MS = 5000;
const SIN_CONEXION = 'No pudimos completar la acción. Revisá tu conexión e intentá de nuevo.';

// Lo consultado manda; `llegados` son los mensajes recibidos mientras tanto.
function unir(consultados: Mensaje[], llegados: Mensaje[]) {
  const ids = new Set(consultados.map((m) => m.id));
  return [...consultados, ...llegados.filter((m) => !ids.has(m.id))]
    .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
    .slice(-50);
}

const AGRUPAR_EVENTOS_MS = 32;
const PAUSA_RELEER_MS = 15_000;
const PAUSA_SIN_AVISOS_MS = 10_000;
const PAUSA_NUEVOS_MS = 10_000;
const PAUSA_SUBASTA_MS = 60_000;

/** Adónde lleva tocar el aviso. */
export type DestinoAviso = 'compras' | { productosDe: string };

export function useFeed(fuente: FuenteLives | null, reloj: Reloj, primeroId: string | undefined, userId: string | null) {
  const [lives, setLives] = useState<Live[] | null>(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [intento, setIntento] = useState(0);
  const [indice, setIndice] = useState(0);
  /** Cambia cuando la lista se reemplaza por lives nuevos: la pantalla vuelve al primero. */
  const [tanda, setTanda] = useState(0);
  const [mensajes, setMensajes] = useState<Record<string, Mensaje[]>>({});
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [bloqueoModerador, setBloqueoModerador] = useState<string | null>(null);
  const [ocupados, setOcupados] = useState<string[]>([]);
  const [bloqueados, setBloqueados] = useState<string[]>([]);
  const [nota, setNota] = useState<{ texto: string; destino?: DestinoAviso }>({ texto: '' });
  const setAviso = useCallback((texto: string, destino?: DestinoAviso) => setNota({ texto, destino }), []);
  const { texto: aviso, destino: avisoDestino } = nota;
  const [pagoId, setPagoId] = useState<string | null>(null);
  const [restringida, setRestringida] = useState(false);
  const [propios, setPropios] = useState<string[]>([]);
  const [, setTic] = useState(0);
  const [conQr, setConQr] = useState(false);
  const [perdidaDe, setPerdidaDe] = useState<string | null>(null);
  const sesionPerdida = userId !== null && perdidaDe === userId;
  const usuario = sesionPerdida ? null : userId;
  const pagos = usuario ? fuente?.pagos : undefined;
  const conQrRef = useRef(conQr);
  conQrRef.current = conQr;
  // Se vuelve a preguntar al abrir un pago, por si la primera consulta falló.
  useEffect(() => {
    if (!pagos) {
      setConQr(false);
      return;
    }
    let vigente = true;
    conLimite(pagos.activos())
      .then((activos) => vigente && setConQr(activos))
      .catch((error: unknown) => console.error('feed: no se pudo saber si hay pago con QR', error));
    return () => {
      vigente = false;
    };
  }, [pagos, pagoId]);

  const previas = useRef(new Map<string, Reserva['estado'] | 'habilitada'>());
  const versiones = useRef(new Map<string, number>());
  const ultimoVencer = useRef(Number.NEGATIVE_INFINITY);
  const cierresLeidos = useRef(new Map<string, number>());
  const pedidas = useRef(0);
  const aplicada = useRef(0);
  const livesRef = useRef(lives);
  livesRef.current = lives;
  const mensajesRef = useRef(mensajes);
  mensajesRef.current = mensajes;

  const activo = lives?.[Math.min(indice, lives.length - 1)];
  const activoId = activo?.id;
  const activoRef = useRef(activoId);
  activoRef.current = activoId;

  const cambiarLive = useCallback((liveId: string, fn: (live: Live) => Live) => {
    setLives((actual) => actual?.map((l) => (l.id === liveId ? fn(l) : l)) ?? actual);
  }, []);
  const cambiarItem = useCallback(
    (liveId: string, item: Partial<ProductoLive> & { id: string }) =>
      cambiarLive(liveId, (l) => ({ ...l, productos: l.productos.map((p) => (p.id === item.id ? { ...p, ...item } : p)) })),
    [cambiarLive],
  );

  const refrescar = useCallback(
    async (liveId: string) => {
      if (!fuente) return;
      try {
        // Si cambió un producto o el live mientras se consultaba, la respuesta ya es vieja.
        for (let vuelta = 0; vuelta < 2; vuelta += 1) {
          const antes = versiones.current.get(liveId);
          const previos = new Set(mensajesRef.current[liveId]?.map((x) => x.id));
          const [live, lista] = await conLimite(Promise.all([fuente.obtener(liveId), fuente.mensajes(liveId)]));
          if (versiones.current.get(liveId) !== antes) continue;
          if (live) cambiarLive(liveId, (l) => ({ ...live, tags: live.tags ?? l.tags }));
          // Los mensajes que llegaron durante la consulta no se pierden.
          setMensajes((m) => ({
            ...m,
            [liveId]: unir(lista, (m[liveId] ?? []).filter((x) => !previos.has(x.id))),
          }));
          return;
        }
      } catch (error) {
        console.error('feed: no se pudo actualizar el live', error);
      }
    },
    [fuente, cambiarLive],
  );

  /** Pone ese live primero; false si ya no está al aire. */
  const abrir = useCallback(
    async (liveId: string, sigue: () => boolean) => {
      if (activoRef.current === liveId) return true;
      if (!fuente) return false;
      const live = await conLimite(fuente.obtener(liveId));
      if (live?.estado !== 'en_vivo') return false;
      if (!sigue()) return true;
      setLives((actual) => [live, ...(actual ?? []).filter((l) => l.id !== liveId)]);
      setIndice(0);
      setTanda((t) => t + 1);
      return true;
    },
    [fuente],
  );

  const cargarReservas = useCallback(async () => {
    if (!fuente || !usuario) return;
    const pedido = (pedidas.current += 1);
    try {
      const nuevas = await conLimite(fuente.reservas());
      // Gana el pedido más nuevo: una respuesta atrasada no puede revivir un estado viejo.
      if (pedido <= aplicada.current) return;
      aplicada.current = pedido;
      let resuelta = false;
      for (const r of nuevas) {
        if (r.puedeVolver && previas.current.has(r.id) && previas.current.get(r.id) !== 'habilitada') {
          resuelta = true;
          setBloqueados((b) => b.filter((id) => id !== r.liveProductoId));
          setAviso(`Ya podés volver a comprar ${r.titulo}.`, { productosDe: r.liveId });
          continue;
        }
        const tardia = previas.current.get(r.id) === 'vencida' && r.estado === 'pagada';
        if (!tardia && (previas.current.get(r.id) !== 'abierta' || r.estado === 'abierta')) continue;
        resuelta = true;
        if (r.estado === 'pagada') {
          const quien = conQrRef.current ? 'Recibimos' : `${r.vendedorNombre.split(' ')[0]} confirmó`;
          setAviso(`${quien} tu pago de ${formatPrecio(r.precio, r.moneda)}. Elegí cómo recibirlo en Mis pujas.`, 'compras');
        } else if (r.estado === 'vencida') {
          setAviso(`Se venció tu plazo para pagar ${r.titulo}.`, { productosDe: r.liveId });
        } else if (r.estado === 'liberada') {
          setAviso(`Soltaste tu reserva de ${r.titulo}.`, { productosDe: r.liveId });
        } else {
          setAviso(`Se canceló tu reserva de ${r.titulo}.`, { productosDe: r.liveId });
        }
      }
      previas.current = new Map(nuevas.map((r) => [r.id, r.puedeVolver ? 'habilitada' : r.estado]));
      setReservas(nuevas);
      if (resuelta && activoRef.current) void refrescar(activoRef.current);
    } catch (error) {
      if (!(error instanceof SesionPerdida)) {
        console.error('feed: no se pudieron cargar las reservas', error);
        return;
      }
      if (pedido <= aplicada.current) return;
      aplicada.current = pedidas.current;
      previas.current.clear();
      setReservas([]);
      setPagoId(null);
      setPropios([]);
      setBloqueados([]);
      setAviso('');
      setPerdidaDe(userId);
    }
  }, [fuente, userId, usuario, refrescar]);

  useEffect(() => {
    if (!fuente) return;
    let vigente = true;
    setErrorCarga(false);
    setLives(null);
    setRestringida(false);
    conLimite(fuente.listar(primeroId))
      .then(async (lista) => {
        // Una cuenta restringida no recibe lives: hay que distinguirlo de que no haya ninguno.
        const habilitada =
          lista.length || !userId
            ? true
            : await conLimite(fuente.habilitada()).catch((error: unknown) => {
                console.error('feed: no se pudo consultar la cuenta', error);
                return true;
              });
        if (!vigente) return;
        setRestringida(!habilitada);
        setLives(lista);
        if (primeroId && habilitada && !lista.some((l) => l.id === primeroId)) setAviso('Ese live no está disponible.');
      })
      .catch((error: unknown) => {
        console.error('feed: no se pudieron cargar los lives', error);
        if (vigente) setErrorCarga(true);
      });
    return () => {
      vigente = false;
    };
  }, [fuente, primeroId, userId, intento]);

  // Lives que empiezan con la pantalla ya abierta. Mirando uno, se suman al final; sin nada que ver, pasan al frente.
  const cargados = lives !== null;
  const sinNadaQueVer = cargados && (!activo || activo.estado === 'finalizado');
  useEffect(() => {
    if (!fuente || !cargados) return;
    let vigente = true;
    let buscando = false;
    let pendiente = false;
    async function buscar() {
      if (buscando) { pendiente = true; return; }
      buscando = true;
      try {
        const conocido = (id: string) => livesRef.current?.some((l) => l.id === id);
        if ((await conLimite(fuente!.alAire())).some((id) => !conocido(id))) {
          const lista = await conLimite(fuente!.listar());
          const nuevos = lista.filter((l) => l.estado === 'en_vivo' && !conocido(l.id));
          if (!vigente || !nuevos.length) return;
          const viendo = livesRef.current?.find((l) => l.id === activoRef.current);
          if (viendo && viendo.estado !== 'finalizado') setLives((actual) => [...(actual ?? []), ...nuevos]);
          else {
            setLives((actual) => [...nuevos, ...(actual ?? []).filter((l) => l.estado !== 'finalizado')]);
            setIndice(0);
            setTanda((t) => t + 1);
          }
        }
      } catch (error) {
        console.error('feed: no se pudo revisar si hay lives nuevos', error);
      } finally {
        buscando = false;
        if (pendiente && vigente) { pendiente = false; void buscar(); }
      }
    }
    const siSeVe = () => { if (document.visibilityState === 'visible') void buscar(); };
    // El aviso inmediato solo hace falta sin nada que ver: mirando un live alcanza con la revisión periódica.
    const salir = sinNadaQueVer ? fuente.suscribirAlAire(() => void buscar()) : undefined;
    const reloj = setInterval(siSeVe, PAUSA_NUEVOS_MS);
    document.addEventListener('visibilitychange', siSeVe);
    return () => {
      vigente = false;
      salir?.();
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', siSeVe);
    };
  }, [fuente, cargados, sinNadaQueVer]);

  useEffect(() => {
    if (!fuente || !usuario) return;
    void cargarReservas();
    return fuente.suscribirReservas(() => void cargarReservas());
  }, [fuente, usuario, cargarReservas]);

  // Red de seguridad sin Realtime: quien tiene algo por pagar no puede quedarse con un estado viejo.
  const hayAbierta = reservas.some((r) => r.estado === 'abierta');
  useEffect(() => {
    if (!hayAbierta) return;
    const intervalo = setInterval(() => void cargarReservas(), PAUSA_RELEER_MS);
    return () => clearInterval(intervalo);
  }, [hayAbierta, cargarReservas]);

  // Cerrar sesión en otra pestaña no avisa: se comprueba al volver.
  useEffect(() => {
    if (!usuario) return;
    const releer = () => void cargarReservas();
    const alVolver = () => document.visibilityState === 'visible' && releer();
    window.addEventListener('focus', releer);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('focus', releer);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [usuario, cargarReservas]);

  useEffect(() => {
    if (pagoId) void cargarReservas();
  }, [pagoId, cargarReservas]);

  useEffect(() => {
    if (!fuente || !activoId) return;
    const marcar = () => versiones.current.set(activoId, (versiones.current.get(activoId) ?? 0) + 1);
    let espera: ReturnType<typeof setTimeout> | undefined;
    let leyendo = false;
    let pendiente = false;
    let vigente = true;
    let conectado = true;
    const releer = () => {
      pendiente = true;
      if (leyendo || espera !== undefined || !vigente) return;
      espera = setTimeout(async () => {
        espera = undefined;
        pendiente = false;
        leyendo = true;
        await refrescar(activoId);
        leyendo = false;
        if (pendiente) releer();
      }, AGRUPAR_EVENTOS_MS);
    };
    const sincronizar = () => {
      releer();
      void cargarReservas();
    };
    const salir = fuente.suscribirLive(activoId, {
      onLive(cambio) {
        marcar();
        cambiarLive(activoId, (l) => {
          const mostrado = l.productos.find((p) => p.id === cambio.productoMostradoId);
          const poster = l.productoMostradoId === cambio.productoMostradoId ? l.poster : (mostrado?.foto ?? null);
          return { ...l, ...cambio, poster };
        });
        // Al quitar, RLS oculta el UPDATE del producto pero no el del live.
        releer();
      },
      onProducto(cambio) {
        marcar();
        const previo = livesRef.current?.find((l) => l.id === activoId)?.productos.find((p) => p.id === cambio.id);
        cambiarItem(activoId, cambio);
        // Los cambios de orden/salida solos se aplican sin consultar. Un UPDATE con el mismo
        // precio también puede ser una edición de descripción; al liberar cambia la subasta.
        if (!previo || previo.precio !== cambio.precio || previo.estado !== cambio.estado ||
            (previo.orden === cambio.orden && previo.salioEn === cambio.salioEn)) releer();
      },
      onMensaje(mensaje) {
        setMensajes((m) => {
          const lista = m[activoId] ?? [];
          return lista.some((x) => x.id === mensaje.id) ? m : { ...m, [activoId]: [...lista, mensaje].slice(-50) };
        });
      },
      onSincronizar: sincronizar,
      onConexion(valor) { conectado = valor; },
    });
    // Sin avisos en vivo, la pantalla no puede quedarse en un producto viejo.
    const respaldo = setInterval(() => {
      if (!conectado && document.visibilityState === 'visible') releer();
    }, PAUSA_SIN_AVISOS_MS);
    const alVolver = () => document.visibilityState === 'visible' && sincronizar();
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', sincronizar);
    return () => {
      vigente = false;
      clearTimeout(espera);
      clearInterval(respaldo);
      salir();
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', sincronizar);
    };
  }, [fuente, activoId, cambiarLive, cambiarItem, refrescar, cargarReservas]);

  // Cuenta regresiva y vencimientos.
  const porVencer = useRef<() => boolean>(() => false);
  porVencer.current = () => {
    const ahora = reloj.ahora();
    return (
      reservas.some((r) => r.estado === 'abierta' && Date.parse(r.venceEn) <= ahora) ||
      (activo?.productos.some((p) => p.estado === 'reservado' && p.venceEn && Date.parse(p.venceEn) <= ahora) ?? false)
    );
  };
  useEffect(() => {
    if (!fuente) return;
    const intervalo = setInterval(() => {
      setTic((t) => t + 1);
      // Al llegar el cierre de una subasta se relee: puede haberse extendido.
      for (const p of activoRef.current ? (livesRef.current?.find((l) => l.id === activoRef.current)?.productos ?? []) : []) {
        const ahora = reloj.ahora();
        if (p.estado !== 'disponible' || !p.subastaCierraEn || Date.parse(p.subastaCierraEn) > ahora) continue;
        const cierre = `${p.id}:${p.subastaCierraEn}`;
        if (ahora - (cierresLeidos.current.get(cierre) ?? Number.NEGATIVE_INFINITY) < PAUSA_SUBASTA_MS) continue;
        cierresLeidos.current.set(cierre, ahora);
        void refrescar(activoRef.current!);
      }
      if (!porVencer.current() || reloj.ahora() - ultimoVencer.current < PAUSA_VENCER_MS) return;
      ultimoVencer.current = reloj.ahora();
      conLimite(fuente.vencer())
        .catch((error: unknown) => console.error('feed: no se pudieron vencer las reservas', error))
        .finally(() => {
          void cargarReservas();
          if (activoId) void refrescar(activoId);
        });
    }, 500);
    return () => clearInterval(intervalo);
  }, [fuente, reloj, activoId, cargarReservas, refrescar]);

  const compra = useMemo(
    () => (fuente ? crearCompra(fuente, { alLlegarTarde: () => void cargarReservas() }) : null),
    [fuente, cargarReservas],
  );

  const comprar = useCallback(
    async (live: Live, item: ProductoLive) => {
      if (!compra || !item.salioEn) return;
      setAviso('');
      setOcupados((o) => [...o, item.id]);
      const enviado = reloj.ahora();
      const resultado = await compra(item);
      if (resultado.tipo === 'ignorado') return;
      setOcupados((o) => o.filter((id) => id !== item.id));
      if (resultado.tipo === 'ganado') {
        const venceEn = resultado.venceEn || new Date(enviado + 15 * 60_000).toISOString();
        const provisional: Reserva = {
          id: resultado.reservaId, liveId: live.id, liveProductoId: item.id, productoId: item.productoId,
          precio: item.precio, moneda: item.moneda, estado: 'abierta', venceEn, pagoReportadoEn: null,
          titulo: item.titulo, foto: item.foto, vendedorNombre: live.vendedorNombre,
        };
        // Lo pedido antes de reservar no la conoce y cerraría la hoja.
        aplicada.current = pedidas.current;
        previas.current.set(provisional.id, 'abierta');
        setReservas((r) => (r.some((x) => x.id === provisional.id) ? r : [provisional, ...r]));
        setPagoId(provisional.id);
        void cargarReservas();
        void refrescar(live.id);
        return;
      }
      if (resultado.tipo === 'moderador') {
        setBloqueoModerador(live.id);
        return;
      }
      setAviso(resultado.mensaje);
      void cargarReservas();
      if (resultado.tipo === 'precio') cambiarItem(live.id, { id: item.id, precio: resultado.precio });
      if (resultado.tipo === 'lista') {
        if (resultado.quitado) {
          cambiarLive(live.id, (l) => ({
            ...l,
            productos: l.productos.filter((p) => p.id !== item.id),
            ...(l.productoMostradoId === item.id ? { productoMostradoId: null, poster: null } : {}),
          }));
        } else cambiarItem(live.id, { id: item.id, salioEn: null });
      }
      if (resultado.tipo === 'no_disponible') setBloqueados((b) => [...b, item.id]);
      void refrescar(live.id);
    },
    [compra, reloj, cargarReservas, refrescar, cambiarItem, cambiarLive],
  );

  /** Acciones idempotentes: ante un fallo se puede repetir sin riesgo. */
  const accion = useCallback(
    async (llamada: () => Promise<Respuesta>): Promise<string | null> => {
      try {
        const respuesta = await conLimite(llamada());
        await cargarReservas();
        return respuesta.ok ? null : respuesta.error;
      } catch (error) {
        console.error('feed: acción sin respuesta', error);
        void cargarReservas();
        return SIN_CONEXION;
      }
    },
    [cargarReservas],
  );

  const enviar = useCallback(
    async (liveId: string, texto: string) => {
      if (!fuente) return false;
      try {
        const respuesta = await conLimite(fuente.enviarMensaje(liveId, texto));
        if (!respuesta.ok) {
          // El cartel del silencio lo muestra el live: no va además como aviso.
          const silenciado = respuesta.codigo === 'SILENCIADO';
          setAviso(silenciado ? '' : respuesta.error);
          void cargarReservas();
          return silenciado ? leerSilencio(respuesta) : false;
        }
        const { mensajeId } = respuesta;
        if (mensajeId) setPropios((p) => [...p, mensajeId]);
        setAviso('');
        void refrescar(liveId);
        return true;
      } catch (error) {
        console.error('feed: no se envió el mensaje', error);
        setAviso('No pudimos enviar el mensaje. Intentá de nuevo.');
        return false;
      }
    },
    [fuente, refrescar, cargarReservas],
  );

  const silencio = useCallback(
    async (liveId: string) => (fuente ? conLimite(fuente.miSilencio(liveId)) : null),
    [fuente],
  );

  return {
    silencio, usuario, sesionPerdida, pagos: conQr ? pagos : undefined, recargarReservas: cargarReservas,
    refrescar, lives, errorCarga, bloqueoModerador, setBloqueoModerador, indice, setIndice, tanda, mensajes, reservas, ocupados, bloqueados, aviso, avisoDestino, setAviso,
    pagoId, setPagoId, restringida, propios, comprar, accion, enviar, abrir,
    reintentar: () => setIntento((i) => i + 1),
  };
}
