'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { crearCompra } from '@/lib/lives/feed/compra';
import type { Reloj } from '@/lib/lives/feed/reloj';
import type { FuenteLives, Live, Mensaje, ProductoLive, Reserva, Respuesta } from '@/lib/lives/feed/types';
import { formatPrecio } from '@/lib/subastas/format';

const PAUSA_VENCER_MS = 5000;
const SIN_CONEXION = 'No pudimos completar la acción. Revisá tu conexión e intentá de nuevo.';

// Lo consultado manda; `llegados` son los mensajes recibidos mientras tanto.
function unir(consultados: Mensaje[], llegados: Mensaje[]) {
  const ids = new Set(consultados.map((m) => m.id));
  return [...consultados, ...llegados.filter((m) => !ids.has(m.id))]
    .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
    .slice(-50);
}

const PAUSA_RELEER_MS = 15_000;

export function useFeed(fuente: FuenteLives | null, reloj: Reloj, primeroId: string | undefined, userId: string | null) {
  const [lives, setLives] = useState<Live[] | null>(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [intento, setIntento] = useState(0);
  const [indice, setIndice] = useState(0);
  const [mensajes, setMensajes] = useState<Record<string, Mensaje[]>>({});
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [ocupados, setOcupados] = useState<string[]>([]);
  const [bloqueados, setBloqueados] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [pagoId, setPagoId] = useState<string | null>(null);
  const [restringida, setRestringida] = useState(false);
  const [propios, setPropios] = useState<string[]>([]);
  const [, setTic] = useState(0);

  const previas = useRef(new Map<string, Reserva['estado']>());
  const versiones = useRef(new Map<string, number>());
  const ultimoVencer = useRef(Number.NEGATIVE_INFINITY);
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
          const [live, lista] = await Promise.all([fuente.obtener(liveId), fuente.mensajes(liveId)]);
          if (versiones.current.get(liveId) !== antes) continue;
          if (live) cambiarLive(liveId, () => live);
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

  const cargarReservas = useCallback(async () => {
    if (!fuente || !userId) return;
    const pedido = (pedidas.current += 1);
    try {
      const nuevas = await conLimite(fuente.reservas());
      // Gana el pedido más nuevo: una respuesta atrasada no puede revivir un estado viejo.
      if (pedido <= aplicada.current) return;
      aplicada.current = pedido;
      let resuelta = false;
      for (const r of nuevas) {
        if (previas.current.get(r.id) !== 'abierta' || r.estado === 'abierta') continue;
        resuelta = true;
        if (r.estado === 'pagada') {
          setAviso(`${r.vendedorNombre.split(' ')[0]} confirmó tu pago de ${formatPrecio(r.precio, r.moneda)}. Coordiná la entrega en Mis órdenes.`);
        } else if (r.estado === 'vencida') {
          setAviso(`Se venció tu plazo. ${r.titulo} vuelve a estar en venta.`);
        } else if (r.estado === 'liberada') {
          setAviso(`${r.titulo} vuelve a estar en venta.`);
        } else {
          setAviso(`Se canceló tu reserva de ${r.titulo}.`);
        }
      }
      previas.current = new Map(nuevas.map((r) => [r.id, r.estado]));
      setReservas(nuevas);
      if (resuelta && activoRef.current) void refrescar(activoRef.current);
    } catch (error) {
      console.error('feed: no se pudieron cargar las reservas', error);
    }
  }, [fuente, userId, refrescar]);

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

  useEffect(() => {
    if (!fuente || !userId) return;
    void cargarReservas();
    return fuente.suscribirReservas(() => void cargarReservas());
  }, [fuente, userId, cargarReservas]);

  // Red de seguridad sin Realtime: quien tiene algo por pagar no puede quedarse con un estado viejo.
  const hayAbierta = reservas.some((r) => r.estado === 'abierta');
  useEffect(() => {
    if (!hayAbierta) return;
    const releer = () => void cargarReservas();
    const alVolver = () => document.visibilityState === 'visible' && releer();
    const intervalo = setInterval(releer, PAUSA_RELEER_MS);
    window.addEventListener('focus', releer);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(intervalo);
      window.removeEventListener('focus', releer);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [hayAbierta, cargarReservas]);

  useEffect(() => {
    if (pagoId) void cargarReservas();
  }, [pagoId, cargarReservas]);

  useEffect(() => {
    if (!fuente || !activoId) return;
    const marcar = () => versiones.current.set(activoId, (versiones.current.get(activoId) ?? 0) + 1);
    const sincronizar = () => {
      void refrescar(activoId);
      void cargarReservas();
    };
    const salir = fuente.suscribirLive(activoId, {
      onLive(cambio) {
        marcar();
        cambiarLive(activoId, (l) => {
          const mostrado = l.productos.find((p) => p.id === cambio.productoMostradoId);
          return { ...l, ...cambio, poster: mostrado?.foto ?? l.poster };
        });
      },
      onProducto(cambio) {
        marcar();
        const previo = livesRef.current?.find((l) => l.id === activoId)?.productos.find((p) => p.id === cambio.id);
        cambiarItem(activoId, cambio);
        // Un producto nuevo o un precio nuevo necesitan los datos completos.
        if (!previo || previo.precio !== cambio.precio) void refrescar(activoId);
      },
      onMensaje(mensaje) {
        setMensajes((m) => {
          const lista = m[activoId] ?? [];
          return lista.some((x) => x.id === mensaje.id) ? m : { ...m, [activoId]: [...lista, mensaje].slice(-50) };
        });
      },
      onSincronizar: sincronizar,
    });
    const alVolver = () => document.visibilityState === 'visible' && sincronizar();
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', sincronizar);
    return () => {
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
      if (!compra) return;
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
      setAviso(resultado.mensaje);
      if (resultado.tipo === 'precio') cambiarItem(live.id, { id: item.id, precio: resultado.precio });
      if (resultado.tipo === 'no_disponible') setBloqueados((b) => [...b, item.id]);
      void refrescar(live.id);
    },
    [compra, reloj, cargarReservas, refrescar, cambiarItem],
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
          setAviso(respuesta.error);
          return false;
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
    [fuente, refrescar],
  );

  return {
    lives, errorCarga, indice, setIndice, mensajes, reservas, ocupados, bloqueados, aviso, setAviso,
    pagoId, setPagoId, restringida, propios, comprar, accion, enviar,
    reintentar: () => setIntento((i) => i + 1),
  };
}
