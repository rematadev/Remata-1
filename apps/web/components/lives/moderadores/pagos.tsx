'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Foto } from '@/components/lives/estudio/foto';
import { conLimite } from '@/lib/lives/feed/con-limite';
import type { FuenteModeracion, PagoModeracion } from '@/lib/lives/moderadores/fuente';
import { falloModeracion, type RespuestaModeracion } from '@/lib/lives/moderadores/modelo';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { HojaModeracion as Hoja } from './hoja-moderacion';
import { useConsulta } from './use-consulta';
import styles from './moderadores.module.css';

const pri = `${styles.boton} ${styles.pri}`;
const sinPagos: PagoModeracion[] = [];
const monto = (p: PagoModeracion) => formatPrecioCentavos(p.precio, p.moneda);

export function PagosModerador({ fuente, liveId, vendedor, pedido, alAtender, permisoPerdido, pagoAutomatico, focoAlternativo }: {
  fuente: FuenteModeracion; liveId: string; vendedor: string;
  /** Reserva que se pidió abrir desde un aviso. */
  pedido: string | null; alAtender(): void;
  permisoPerdido(): void; pagoAutomatico(mensaje: string): void; focoAlternativo(): HTMLElement | null;
}) {
  const [lista, setLista] = useState<HTMLButtonElement | null>(null);
  const [confirmacion, setConfirmacion] = useState<{ pago: PagoModeracion; abridor: HTMLElement } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [resultado, setResultado] = useState<{ pago: PagoModeracion; respuesta: RespuestaModeracion } | null>(null);
  const montado = useRef(false);
  const enCurso = useRef(false);
  const seccion = useRef<HTMLElement>(null);
  const focoDentro = useRef(false);
  const verReservas = useRef<HTMLButtonElement>(null);
  const sinVender = useRef(new Set<string>());
  const leer = useCallback(() => fuente.listaPagos(liveId), [fuente, liveId]);
  const { datos, fallo, refrescar } = useConsulta(leer, null, true);
  const pagos = datos?.ok ? datos.pagos : sinPagos;
  const error = fallo || (datos && !datos.ok && datos.codigo === 'SIN_RESPUESTA') ? 'No pudimos actualizar los pagos.' :
    datos && !datos.ok ? datos.error : '';
  const reportados = pagos.filter((p) => !p.vendido && p.pago_reportado_en).length;

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      if (focoDentro.current) focoAlternativo()?.focus();
    };
  }, [focoAlternativo]);
  useEffect(() => fuente.suscribir(liveId, 'pagos', () => void refrescar()), [fuente, liveId, refrescar]);
  useEffect(() => {
    const reloj = setInterval(() => { if (document.visibilityState === 'visible') void refrescar(); }, 10_000);
    return () => clearInterval(reloj);
  }, [refrescar]);
  useEffect(() => {
    if (datos && !datos.ok && datos.codigo === 'LIVE_NO_ENCONTRADO') permisoPerdido();
  }, [datos, permisoPerdido]);
  useEffect(() => {
    if (!confirmacion || enCurso.current || !datos) return;
    if ((!datos.ok && ['SIN_SESION', 'CUENTA_RESTRINGIDA'].includes(datos.codigo)) ||
      (datos.ok && !datos.pagos.some((p) => p.reserva_id === confirmacion.pago.reserva_id && !p.vendido))) {
      setConfirmacion(null);
      if (datos.ok) setAviso('Esta reserva ya no está disponible para confirmar.');
    }
  }, [confirmacion, datos]);

  // Al marcar vendido la hoja se cierra sola, lo haya hecho esta persona o el vendedor desde su pantalla.
  useEffect(() => {
    if (!datos?.ok) return;
    const vendido = datos.pagos.find((p) => p.vendido && sinVender.current.has(p.reserva_id));
    sinVender.current = new Set(datos.pagos.filter((p) => !p.vendido).map((p) => p.reserva_id));
    // Si está confirmando otro producto, no se le saca la hoja de abajo.
    if (!vendido || (confirmacion && confirmacion.pago.reserva_id !== vendido.reserva_id)) return;
    setConfirmacion(null);
    setLista(null);
    setResultado(null);
    setAviso(`${vendido.titulo} se marcó como vendido.`);
  }, [confirmacion, datos]);

  useEffect(() => { if (pedido) void refrescar(); }, [pedido, refrescar]);
  useEffect(() => {
    if (!pedido) return;
    const espera = setTimeout(() => { alAtender(); setResultado(null); setAviso('No encontramos esa reserva abierta. Puede que ya se haya cerrado.'); }, 6000);
    return () => clearTimeout(espera);
  }, [alAtender, pedido]);
  useEffect(() => {
    const pago = pedido && !ocupado && pagos.find((p) => p.reserva_id === pedido && !p.vendido);
    if (!pago) return;
    alAtender();
    setAviso('');
    setResultado(null);
    setConfirmacion({ pago, abridor: verReservas.current! });
  }, [alAtender, ocupado, pagos, pedido]);

  const focoLista = () => seccion.current?.querySelector<HTMLButtonElement>('dialog[open]:not([inert]) [data-cerrar]') ?? focoAlternativo();
  const reserva = confirmacion && pagos.find((p) => p.reserva_id === confirmacion.pago.reserva_id && !p.vendido);
  async function confirmar() {
    if (enCurso.current || !reserva || error) return;
    enCurso.current = true;
    setOcupado(true);
    const respuesta = await conLimite(fuente.confirmarPago(reserva.reserva_id)).catch(() => falloModeracion());
    if (!montado.current) return;
    if (!respuesta.ok && respuesta.codigo === 'PAGO_AUTOMATICO') return pagoAutomatico(respuesta.error);
    setConfirmacion(null);
    if (respuesta.ok) setLista(null);
    setResultado({ pago: reserva, respuesta });
    await refrescar();
    enCurso.current = false;
    if (montado.current) setOcupado(false);
  }

  let mensaje = aviso;
  if (resultado) {
    const { pago, respuesta } = resultado;
    if (respuesta.ok) mensaje = `${pago.titulo} se marcó como vendido.`;
    else if (respuesta.codigo !== 'SIN_RESPUESTA') mensaje = respuesta.error;
    else if (ocupado) mensaje = 'No recibimos la respuesta. Estamos revisando la reserva…';
    else if (error || !datos?.ok) mensaje = 'No recibimos la respuesta. Actualizá la lista para saber cómo quedó la reserva.';
    else if (pagos.some((p) => p.reserva_id === pago.reserva_id && p.vendido)) mensaje = 'No recibimos la respuesta. El producto figura como vendido.';
    else if (pagos.some((p) => p.reserva_id === pago.reserva_id)) mensaje = 'No recibimos la respuesta. La reserva sigue disponible en la lista.';
    else mensaje = 'No recibimos la respuesta. La reserva ya no figura en la lista.';
  }
  const estadoLista = error ? <div className={styles.pila}>
    <p role="alert">{error}</p>
    <button className={styles.boton} type="button" onClick={() => void refrescar()}>Reintentar</button>
  </div> : !datos ? <p role="status">Cargando los pagos…</p> : null;

  return <section ref={seccion} className={`${styles.pila} ${styles.productos}`} aria-labelledby="pagos-moderacion"
    onFocusCapture={() => { focoDentro.current = true; }}
    onBlurCapture={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) focoDentro.current = false; }}>
    <h2 className={styles.subtitulo} id="pagos-moderacion">Pagos para confirmar</h2>
    <button ref={verReservas} className={`${styles.boton} ${styles.enlacePagos}`} type="button" onClick={(e) => {
      setAviso(''); setResultado(null); setLista(e.currentTarget);
    }}>
      Ver reservas {datos?.ok && !error && <span className={styles.cuenta}>{reportados} {reportados === 1 ? 'avisado' : 'avisados'}</span>}
    </button>
    {!lista && mensaje && <p role="status">{mensaje}</p>}
    {!lista && estadoLista}
    {lista && <Hoja titulo="Pagos para confirmar" etiquetaCerrar="Cerrar pagos" enSegundoPlano={Boolean(confirmacion)}
      abridor={lista} alternativa={focoAlternativo} onCerrar={() => setLista(null)}>
      <p className={styles.meta}>Confirmá solo si la plata ya llegó a la cuenta de {vendedor}.</p>
      <p role="status" aria-atomic="true">{mensaje}</p>
      {!confirmacion && estadoLista}
      {datos?.ok && (pagos.length ? <ul className={styles.lista}>
        {pagos.map((p) => <li className={`${styles.fila} ${styles.pila}`} key={p.reserva_id}>
          <div className={styles.fichaPago}>
            <Foto src={p.foto} />
            <div>
              <b>{p.titulo}</b>
              <p>{monto(p)}</p>
              <p className={styles.meta}>{p.comprador_nombre ?? 'Comprador'}</p>
              <span className={styles.cuenta}>{p.vendido ? 'Vendido' : p.pago_reportado_en ? 'Avisó que pagó' : 'Esperando el pago'}</span>
            </div>
          </div>
          {!p.vendido && !error && <button className={styles.boton} type="button" disabled={ocupado}
            aria-label={`Marcar vendido ${p.titulo}`} onClick={(e) => {
              setResultado(null); setAviso(''); setConfirmacion({ pago: p, abridor: e.currentTarget });
            }}>Marcar vendido</button>}
        </li>)}
      </ul> : <p className={styles.meta}>No hay reservas para mostrar.</p>)}
    </Hoja>}
    {confirmacion && <Hoja titulo="¿Marcar como vendido?" etiquetaCerrar="Cerrar confirmación"
      abridor={confirmacion.abridor} alternativa={focoLista} onCerrar={() => { if (!enCurso.current) setConfirmacion(null); }}>
      <p>Vas a marcar <b>{confirmacion.pago.titulo}</b> como vendido por {monto(confirmacion.pago)}.</p>
      <p className={styles.aviso}>No se deshace. Confirmá solo si comprobaste que la plata llegó a la cuenta de {vendedor}.</p>
      {estadoLista}
      {ocupado && <p role="status">Confirmando el pago…</p>}
      <button className={pri} type="button" disabled={ocupado || Boolean(error) || !reserva}
        onClick={() => void confirmar()}>Sí, marcar vendido</button>
      <button className={styles.boton} type="button" disabled={ocupado} onClick={() => setConfirmacion(null)}>Todavía no</button>
    </Hoja>}
  </section>;
}
