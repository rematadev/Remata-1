'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Check, Clock, Download, ShieldCheck, Share, TriangleAlert } from 'lucide-react';
import { formatoCuenta } from '@/lib/lives/feed/reloj';
import type { Pago, ProveedorPagos } from '@/lib/pagos/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { archivoQr, QrPago } from './qr';
import type { Cobrando, Momento } from './use-cobro';
import styles from './pagos.module.css';

export const TITULOS: Record<Momento, string> = {
  creando: 'Pagá tu compra',
  pagar: 'Pagá tu compra',
  comprobando: 'Pagá tu compra',
  buscando: 'Estamos buscando tu pago',
  pagado: '¡Es tuyo!',
  vencido: 'Se terminó el tiempo para pagar',
  plazo: 'El plazo para pagar ya venció.',
  tarde: 'Tu pago llegó tarde',
  falla: 'No pudimos crear tu QR',
};

export type Compra = { titulo?: string; foto?: string | null; vendedor?: string; monto?: number; moneda?: string };

type Props = {
  cobro: Cobrando;
  pagos: ProveedorPagos;
  compra: Compra;
  /** En una subasta el producto no se pierde si vence el QR. */
  subasta?: boolean;
  /** La reserva sigue abierta. */
  reservado?: boolean;
  onVolver?(): void;
  onSoltar?(): Promise<string | null>;
  /** Ya se mostró cómo terminó el pago. */
  onVisto?(pago: Pago): void;
};

const hora = (iso: string) =>
  new Date(iso).toLocaleString('es-BO', {
    timeZone: 'America/La_Paz', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });

function puedeCompartir() {
  try {
    return Boolean(navigator.canShare?.({ files: [new File([''], 'qr.png', { type: 'image/png' })] }));
  } catch {
    return false;
  }
}

function Devuelto({ pago }: { pago: Pago }) {
  const monto = formatPrecioCentavos(pago.monto, pago.moneda);
  const hecho = pago.estado === 'devuelto';
  return (
    <>
      <p className={styles.etiqueta}>
        {hecho ? <Check aria-hidden="true" size={18} /> : <Clock aria-hidden="true" size={18} />}
        {hecho ? 'Devolución hecha' : 'Devolución en camino'}
      </p>
      <p>
        Cuando entró, la compra ya no se podía completar.{' '}
        <strong>{hecho ? `Ya te devolvimos los ${monto}.` : `Te devolvemos los ${monto} completos.`}</strong>
      </p>
      <ol className={styles.pasos}>
        <li>
          <b>Recibimos tu pago</b>
          {pago.pagadoEn && <p>{hora(pago.pagadoEn)}</p>}
        </li>
        <li aria-current={hecho ? undefined : 'step'}>
          <b>Preparamos la devolución</b>
          {!hecho && <p>Si necesitamos algo, te avisamos.</p>}
        </li>
        <li>
          <b>Te llega la plata</b>
          {!hecho && <p>Te avisamos cuando salga.</p>}
        </li>
      </ol>
    </>
  );
}

export function VistaPago({ cobro, pagos, compra, subasta, reservado, onVolver, onSoltar, onVisto }: Props) {
  const { momento, pago, resta } = cobro;
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [guardado, setGuardado] = useState(false);
  const [compartible, setCompartible] = useState(false);
  const [ordenId, setOrdenId] = useState<string | null>(null);

  const monto = cobro.cobro?.monto ?? pago?.monto ?? compra.monto;
  const moneda = cobro.cobro?.moneda ?? pago?.moneda ?? compra.moneda;
  const precio = monto === undefined ? '' : formatPrecioCentavos(monto, moneda);
  const vendedor = compra.vendedor?.split(' ')[0] ?? 'Quien vende';
  const archivo = `qr-remata-${monto}.png`;
  const simular = pago ? pagos.simulador(pago.proveedor) : null;
  const reservaId = pago?.reservaId;

  useEffect(() => setCompartible(puedeCompartir()), []);
  useEffect(() => {
    if (pago && (momento === 'tarde' || momento === 'pagado')) onVisto?.(pago);
  }, [momento, pago, onVisto]);
  useEffect(() => {
    if (momento !== 'pagado' || !reservaId) return;
    pagos.ordenDeReserva(reservaId).then(setOrdenId).catch((e: unknown) => console.error('pagos: sin la orden', e));
  }, [momento, reservaId, pagos]);

  function guardar() {
    const png = cobro.cobro && archivoQr(cobro.cobro.contenidoQr, archivo);
    if (!png) return setError('No pudimos guardar el QR. Probá con una captura de pantalla.');
    const enlace = document.createElement('a');
    enlace.href = png.url;
    enlace.download = archivo;
    enlace.click();
    setGuardado(true);
  }

  async function enviar() {
    const png = cobro.cobro && archivoQr(cobro.cobro.contenidoQr, archivo);
    if (!png) return;
    try {
      await navigator.share({ files: [png.archivo] });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError('No pudimos enviar el QR. Probá con “Guardar QR”.');
    }
  }

  async function ejecutar(llamada: () => Promise<string | null>) {
    setOcupado(true);
    setError('');
    try {
      setError((await llamada()) ?? '');
    } catch (e) {
      console.error('pagos: acción sin respuesta', e);
      setError('No pudimos completar la acción. Revisá tu conexión e intentá de nuevo.');
    }
    setOcupado(false);
  }

  const sigue = subasta
    ? 'Tu compra sigue en pie mientras lo revisamos.'
    : reservado && !cobro.cumplido
      ? 'El producto sigue reservado para vos hasta que termine el plazo.'
      : 'Si llegó, te quedás con el producto o te devolvemos la plata.';

  const estado: Record<Momento, string> = {
    creando: 'Creando tu QR…',
    comprobando: 'Se cumplió el plazo. Comprobando tu pago…',
    pagar: guardado
      ? 'QR descargado. Ahora pagalo desde tu app.'
      : resta !== null && resta <= 60_000
        ? 'Queda menos de un minuto para pagar.'
        : 'Esperando tu pago. Esta pantalla se actualiza sola.',
    buscando: 'Te avisamos acá apenas aparezca.',
    pagado: 'Pago recibido',
    vencido: TITULOS.vencido,
    plazo: TITULOS.plazo,
    tarde: TITULOS.tarde,
    falla: TITULOS.falla,
  };
  const estadoVisible = ['creando', 'comprobando', 'pagar', 'buscando', 'pagado'].includes(momento);

  const boton = (texto: string, alTocar: () => void, clase = styles.sec, deshabilitado = false) => (
    <button type="button" className={`${styles.btn} ${clase}`} disabled={deshabilitado} onClick={alTocar}>{texto}</button>
  );
  const volver = (clase?: string) => onVolver && boton('Volver al live', onVolver, clase);

  const producto = (bajada?: string) => compra.titulo && (
    <div className={styles.fila}>
      {compra.foto && <img className={styles.foto} src={compra.foto} alt="" />}
      <div className={styles.crece}>
        <h3>{compra.titulo}</h3>
        {bajada && <p className={styles.meta}>{bajada}</p>}
      </div>
      <p className={styles.precio}>{precio}</p>
    </div>
  );

  return (
    <div className={styles.pila}>
      <p role="status" className={!estadoVisible ? styles.sr : momento === 'pagado' ? styles.etiqueta : styles.meta}>
        {momento === 'pagado' && <Check aria-hidden="true" size={18} />}
        {estado[momento]}
      </p>

      {(momento === 'pagar' || momento === 'creando' || momento === 'comprobando') && (
        <>
          {resta !== null && (
            <p className={styles.cuenta}>
              <Clock aria-hidden="true" size={18} />
              <span className={styles.sr}>Te quedan</span>
              <span role="timer" className={styles.tiempo}>{formatoCuenta(resta)}</span>
            </p>
          )}
          {producto(compra.vendedor && `La vende ${compra.vendedor}`)}
        </>
      )}

      {momento === 'pagar' && cobro.cobro && (
        <>
          <div className={styles.marco}>
            <QrPago contenido={cobro.cobro.contenidoQr} className={styles.qr} />
            <p className={styles.meta}>Solo para esta compra, por {precio} exactos</p>
          </div>
          <div className={styles.botones}>
            <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={guardar}>
              <Download aria-hidden="true" size={18} />Guardar QR
            </button>
            {compartible && (
              <button type="button" className={`${styles.btn} ${styles.sec}`} onClick={() => void enviar()}>
                <Share aria-hidden="true" size={18} />Enviar
              </button>
            )}
          </div>
          <div className={styles.aviso}>
            <ShieldCheck aria-hidden="true" size={22} />
            <p><b>Tu pago está protegido.</b> {vendedor} cobra recién cuando recibís el producto.</p>
          </div>
          <section className={styles.como}>
            <h3>Cómo pagar desde este celular</h3>
            <ol>
              <li>Tocá “Guardar QR”.</li>
              <li>Abrí la app de tu banco o billetera y elegí pagar con una imagen.</li>
              <li>Volvé acá. No hace falta mandar el comprobante.</li>
            </ol>
          </section>
          {simular && boton(
            'Simular el pago (prueba)',
            () => void ejecutar(async () => {
              const r = await simular(cobro.cobro!.pagoId);
              return r.ok ? null : r.error;
            }),
            styles.prueba,
            ocupado,
          )}
          {boton('Ya pagué y no se actualiza', cobro.buscar)}
          {onSoltar && (confirmando ? (
            <div className={styles.aviso}>
              <div className={styles.pila}>
                <p><b>¿Soltar este producto?</b> Vuelve a la venta para todos. Si ya pagaste, no lo sueltes: esperá a que aparezca tu pago.</p>
                <p>Para volver a comprarlo en este live, {vendedor} te lo tiene que permitir.</p>
                {boton('Seguir con mi compra', () => setConfirmando(false), styles.pri)}
                {boton('Sí, soltarlo', () => void ejecutar(onSoltar), styles.sec, ocupado)}
              </div>
            </div>
          ) : boton('Ya no lo quiero', () => setConfirmando(true), styles.texto))}
        </>
      )}

      {momento === 'buscando' && (
        <>
          <p><strong>No pagues de nuevo.</strong> A veces el aviso tarda unos minutos. {sigue}</p>
          {producto()}
          {volver(styles.pri)}
          {!cobro.cumplido && cobro.cobro && boton('Todavía no pagué: ver el QR', cobro.verQr)}
        </>
      )}

      {momento === 'pagado' && pago && (
        <>
          {producto(pago.pagadoEn ? `Pagaste con QR el ${hora(pago.pagadoEn)}` : undefined)}
          <div className={styles.aviso}>
            <ShieldCheck aria-hidden="true" size={22} />
            <p><b>Tus {precio} quedan retenidos.</b> {vendedor} los cobra cuando recibís el producto y está todo bien.</p>
          </div>
          <h3>Lo que sigue</h3>
          <ol className={styles.pasos}>
            <li><b>Pagaste</b></li>
            <li aria-current="step">
              <b>Elegí cómo recibirlo</b>
              <p>Un día y lugar de quien vende, o coordinan por WhatsApp.</p>
            </li>
            <li><b>Revisá el producto y confirmá</b><p>Te vamos a preguntar si te llegó.</p></li>
          </ol>
          {!subasta && (
            <Link className={`${styles.btn} ${styles.pri}`} href={(ordenId ? `/ordenes/live/${ordenId}` : '/mis-ordenes?tab=ganadas') as Route}>
              Elegir cómo recibirlo
            </Link>
          )}
          {volver()}
        </>
      )}

      {momento === 'vencido' && (
        <>
          <p>
            {subasta
              ? 'Tu compra sigue en pie: este QR ya no sirve, pedí otro para pagar.'
              : `El producto volvió a la venta y este QR ya no sirve. Para comprarlo de nuevo en este live, ${vendedor} te lo tiene que permitir.`}
          </p>
          <div className={styles.aviso}>
            <TriangleAlert aria-hidden="true" size={22} />
            <p>
              <b>¿Pagaste igual?</b> No hace falta mandar el comprobante: buscamos tu pago
              {subasta ? ' y, si llegó, la compra queda pagada.' : ' y, si llegó, te quedás con el producto o te devolvemos la plata.'}
            </p>
          </div>
          {subasta ? boton('Pedir otro QR', cobro.reintentar, styles.pri) : volver(styles.pri)}
          {boton('Ya pagué: buscar mi pago', cobro.buscar)}
        </>
      )}

      {momento === 'plazo' && (
        <div className={styles.aviso}>
          <TriangleAlert aria-hidden="true" size={22} />
          <p><b>¿Pagaste igual?</b> No hace falta mandar el comprobante. Si tu pago entra con la compra cancelada, te lo devolvemos completo.</p>
        </div>
      )}

      {momento === 'tarde' && pago && (
        <>
          <Devuelto pago={pago} />
          {volver(styles.pri)}
          <Link className={`${styles.btn} ${styles.sec}`} href={'/mis-ordenes?tab=ganadas' as Route}>Ver mi devolución</Link>
        </>
      )}

      {momento === 'falla' && (
        <>
          <p>
            No pudimos hablar con el servicio de pagos. <strong>No se te cobró nada</strong>
            {subasta ? ' y tu compra sigue en pie.' : reservado ? '. El producto sigue reservado para vos.' : ' y el producto volvió a la venta.'}
          </p>
          {(subasta || reservado) && boton('Intentar de nuevo', cobro.reintentar, styles.pri)}
          {volver()}
        </>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
