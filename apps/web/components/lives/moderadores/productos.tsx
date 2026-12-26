'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, SkipForward } from 'lucide-react';
import { CargaRapida } from '@/components/lives/carga-rapida/carga-rapida';
import { AgregarProducto, EditarProducto, QuitarProducto } from '@/components/lives/estudio/dialogos';
import { bloqueoEnPantalla, bloqueoProductoModerado, estadoProducto, elegirSiguiente, FichaProducto, HojaLista, nadaParaMostrar } from '@/components/lives/estudio/lista-productos';
import { VolverAComprar } from '@/components/lives/estudio/volver-a-comprar';
import { useOrdenDeLista } from '@/components/lives/estudio/use-orden-de-lista';
import { crearServicios } from '@/lib/lives/carga-rapida/servicios';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { agruparProductosLive } from '@/lib/lives/feed/lista-productos';
import type { ProductoLive } from '@/lib/lives/feed/types';
import type { AccionProducto, FuenteModeracion, ListaProductos } from '@/lib/lives/moderadores/fuente';
import { falloModeracion, type RespuestaModeracion } from '@/lib/lives/moderadores/modelo';
import { HojaModeracion as Hoja } from './hoja-moderacion';
import { useConsulta } from './use-consulta';
import styles from './moderadores.module.css';

const sinLista: ListaProductos = { productos: [], productoMostradoId: null };
const sinPermiso = (codigo: string) => ['SIN_SESION', 'CUENTA_RESTRINGIDA', 'NO_VERIFICADO', 'LIVE_NO_ENCONTRADO', 'ESTADO_LIVE'].includes(codigo);
async function leerSinBorrar<T>(pedido: Promise<RespuestaModeracion<T>>) {
  const r = await pedido;
  if (!r.ok && !sinPermiso(r.codigo)) throw Error(r.error);
  return r;
}
type Editor = { tipo: 'editar' | 'quitar'; producto: ProductoLive; abridor: HTMLElement | null };
type HojaPrincipal = { tipo: 'lista' | 'catalogo' | 'carga'; abridor: HTMLElement };

export function ProductosModerador({ fuente, liveId, vendedor, usuario, alAire, pideLista, alAtender, permisoPerdido, focoAlternativo }: {
  fuente: FuenteModeracion; liveId: string; vendedor: string; usuario: string; alAire: boolean;
  /** Un aviso pidió ver la lista: se abre cuando no hay otra ventana en uso. */
  pideLista: boolean; alAtender(): void;
  permisoPerdido(): void; focoAlternativo(): HTMLElement | null;
}) {
  const [hoja, setHoja] = useState<HojaPrincipal | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aviso, setAviso] = useState('');
  const [errorOrden, setErrorOrden] = useState('');
  const [cambiandoPantalla, setCambiandoPantalla] = useState(false);
  const pasando = useRef(false);
  const [servicios] = useState(() => fuente.serviciosCarga ?? crearServicios());
  const seccion = useRef<HTMLElement>(null);
  const listaBtn = useRef<HTMLButtonElement>(null);
  const focoDentro = useRef(false);
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      if (focoDentro.current) focoAlternativo()?.focus();
    };
  }, [focoAlternativo]);

  const leer = useCallback(() => leerSinBorrar(fuente.listaProductos(liveId)), [fuente, liveId]);
  const lista = useConsulta(leer);
  const leerCatalogo = useCallback(() => leerSinBorrar(fuente.catalogoProductos(liveId)), [fuente, liveId]);
  const catalogo = useConsulta(hoja?.tipo === 'catalogo' ? leerCatalogo : null);
  const leerPersonas = useCallback(() => leerSinBorrar(fuente.sinRecompra(liveId)), [fuente, liveId]);
  const personas = useConsulta(alAire ? leerPersonas : null);
  const refrescarPersonas = personas.refrescar;
  const refrescarLista = lista.refrescar;
  const refrescarCatalogo = catalogo.refrescar;
  const refrescar = useCallback(() => Promise.all([refrescarLista(), refrescarCatalogo(), refrescarPersonas()]), [refrescarLista, refrescarCatalogo, refrescarPersonas]);
  useEffect(() => fuente.suscribir(liveId, 'productos', () => void refrescar()), [fuente, liveId, refrescar]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refrescar(); }, 15_000);
    return () => clearInterval(t);
  }, [refrescar]);
  useEffect(() => {
    const negado = [lista.datos, catalogo.datos].some((r) => r && !r.ok && sinPermiso(r.codigo));
    if (negado) permisoPerdido();
  }, [catalogo.datos, lista.datos, permisoPerdido]);

  const datos = lista.datos?.ok ? lista.datos : sinLista;
  const grupos = agruparProductosLive(datos);
  const orden = useOrdenDeLista(liveId, grupos.siguientes, (_id, ids) => cambiar({ tipo: 'ordenar', ids }), setAviso, setErrorOrden);
  const ahoraMs = Date.now();
  const errorLista = lista.fallo || (lista.datos && !lista.datos.ok);
  const disponible = Boolean(lista.datos?.ok && !lista.fallo);
  const enLaLista = new Set(datos.productos.map((p) => p.productoId));
  const nombre = vendedor.split(' ')[0];
  const marco = { hoja: Hoja, alternativa: focoAlternativo };
  const abrirHoja = (tipo: HojaPrincipal['tipo'], abridor: HTMLElement) => { setAviso(''); setErrorOrden(''); setHoja({ tipo, abridor }); };
  const cerrar = () => setHoja(null);
  useEffect(() => {
    if (!pideLista || (hoja && hoja.tipo !== 'lista') || editor || !listaBtn.current || listaBtn.current.disabled) return;
    alAtender();
    if (!hoja) setHoja({ tipo: 'lista', abridor: listaBtn.current });
  });
  const abrirEditor = (tipo: Editor['tipo'], producto: ProductoLive) => setEditor({
    tipo, producto, abridor: document.activeElement instanceof HTMLElement ? document.activeElement : null,
  });
  const cerrarEditor = () => setEditor(null);
  const focoEditor = () => seccion.current?.querySelector<HTMLElement>('dialog[open]:not([inert]) [data-cerrar]') ?? listaBtn.current ?? focoAlternativo();
  const actual = editor && datos.productos.find((p) => p.id === editor.producto.id);
  const bloqueo = !actual ? 'Este producto ya no está en la lista.' : bloqueoProductoModerado(actual) ||
    (editor?.tipo === 'quitar' && actual.id === datos.productoMostradoId ? bloqueoEnPantalla : '');

  async function cambiar(accion: AccionProducto, mensaje?: string) {
    const r = await conLimite(fuente.gestionarProducto(liveId, accion)).catch(() => falloModeracion());
    if (!montado.current) return r;
    if (!r.ok && sinPermiso(r.codigo)) permisoPerdido();
    else {
      // PRODUCTO_NO_ENCONTRADO también puede ocultar una baja de Productos. La lectura autorizada lo distingue.
      await refrescar();
      if (r.ok && mensaje) setAviso(mensaje);
    }
    return r;
  }

  /** `desde` es lo que se veía al tocar: si el vendedor ya pasó de producto, no se saltea otro. */
  async function pantalla(accion: Extract<AccionProducto, { tipo: 'mostrar' | 'pasar' }>, mensaje: string) {
    if (pasando.current) return false;
    pasando.current = true;
    setCambiandoPantalla(true);
    setAviso('');
    const r = await cambiar(accion, mensaje);
    pasando.current = false;
    if (!montado.current) return r.ok;
    setCambiandoPantalla(false);
    if (!r.ok) setAviso(r.error);
    return r.ok;
  }
  const volver = <VolverAComprar personas={personas.datos?.ok ? personas.datos.personas : []} permitir={async (id) => {
    const r = await conLimite(fuente.permitirRecompra(liveId, id)).catch(() => falloModeracion());
    if (montado.current) await refrescar();
    return r;
  }} />;
  const { nuevo, repetido } = elegirSiguiente(grupos, ahoraMs);
  const sigue = nuevo ?? repetido;
  const pasar = () => void (nuevo || !repetido
    ? pantalla({ tipo: 'pasar', desde: datos.productoMostradoId }, 'Cambió el producto en pantalla.')
    : pantalla({ tipo: 'mostrar', id: repetido.id }, `Ahora: ${repetido.titulo}.`));

  // Incluye las hojas: si se pierde el acceso y desaparece su disparador, el foco vuelve al título de la sala.
  return <section ref={seccion} className={`${styles.pila} ${styles.productos}`} aria-labelledby="productos-moderacion"
    onFocusCapture={() => { focoDentro.current = true; }}
    onBlurCapture={(e) => { if (e.relatedTarget && !seccion.current?.contains(e.relatedTarget)) focoDentro.current = false; }}>
    <div>
      <h2 id="productos-moderacion" className={styles.subtitulo}>Productos del live</h2>
      <p className={styles.meta}>{nombre} y vos eligen qué sale en pantalla.</p>
    </div>
    {errorLista ? <p role="alert">No pudimos actualizar la lista. <button type="button" className={styles.boton} onClick={() => void refrescarLista()}>Reintentar</button></p> :
      !disponible ? <p role="status">Cargando la lista…</p> : <div className={styles.pila}>
        <p className="eyebrow">Ahora en pantalla</p>
        {grupos.ahora ? <FichaProducto producto={grupos.ahora} estado={estadoProducto(grupos.ahora, 'En venta', ahoraMs)} /> :
          <p className={styles.meta}>No hay ningún producto en pantalla.</p>}
        {alAire && <>
          <p className={styles.meta}>{sigue ? <>Sigue: <b>{sigue.titulo}</b>{!nuevo && ' (ya salió y no se vendió)'}</> : nadaParaMostrar}</p>
          <button className={`${styles.boton} ${styles.pri}`} type="button" disabled={!sigue || cambiandoPantalla} onClick={pasar}>
            <SkipForward size={18} aria-hidden="true" /> Pasar al siguiente</button>
        </>}
      </div>}
    <div className={styles.acciones}>
      <button ref={listaBtn} className={styles.boton} type="button" disabled={!disponible}
        onClick={(e) => abrirHoja('lista', e.currentTarget)}>Ver lista</button>
      <button className={styles.boton} type="button" onClick={(e) => abrirHoja('catalogo', e.currentTarget)}>
        <Plus size={18} aria-hidden="true" /> Agregar</button>
      <button className={styles.boton} type="button" onClick={(e) => abrirHoja('carga', e.currentTarget)}>
        <ImagePlus size={18} aria-hidden="true" /> Cargar nuevo</button>
    </div>
    {!hoja && <p role="status">{aviso}</p>}
    {hoja?.tipo !== 'lista' && volver}
    {hoja?.tipo === 'lista' && <HojaLista {...marco} moderador abridor={hoja.abridor} onCerrar={cerrar} enSegundoPlano={Boolean(editor)}
      grupos={{ ...grupos, siguientes: orden.productos }} ahoraMs={ahoraMs} ordenando={orden.actualizando} onMover={orden.mover}
      cambiandoPantalla={cambiandoPantalla}
      onMostrar={(id) => pantalla({ tipo: 'mostrar', id }, `Ahora: ${datos.productos.find((p) => p.id === id)?.titulo ?? 'otro producto'}.`)}
      onEditar={(p) => abrirEditor('editar', p)} onQuitar={(p) => abrirEditor('quitar', p)} pie={null}
      feedback={<>{errorOrden && <p className={styles.aviso} role="alert">{errorOrden}</p>}
        {errorLista && <p role="alert">No pudimos actualizar la lista.</p>}
        <p role="status">{aviso}</p>{volver}</>} />}
    {editor?.tipo === 'editar' && <EditarProducto hoja={Hoja} producto={actual ?? editor.producto} abridor={editor.abridor}
      alternativa={focoEditor} bloqueo={bloqueo} onCerrar={cerrarEditor}
      guardar={(precio, descripcion) => cambiar({ tipo: 'editar', id: editor.producto.id, precio, descripcion }, 'Se guardaron los cambios.')} />}
    {editor?.tipo === 'quitar' && <QuitarProducto hoja={Hoja} producto={editor.producto} abridor={editor.abridor}
      alternativa={focoEditor} bloqueo={bloqueo} vendedorModerado={nombre} onCerrar={cerrarEditor}
      quitar={() => cambiar({ tipo: 'quitar', id: editor.producto.id }, `${editor.producto.titulo} salió de la lista.`)} />}
    {hoja?.tipo === 'catalogo' && (catalogo.datos?.ok ? <AgregarProducto {...marco} abridor={hoja.abridor} vendedorModerado={nombre}
      disponibles={catalogo.datos.productos.filter((p) => !enLaLista.has(p.id))} onCerrar={cerrar}
      onCargar={() => setHoja({ ...hoja, tipo: 'carga' })}
      agregar={(id, precio) => cambiar({ tipo: 'agregar', id, precio }, 'Se agregó al final de la lista.')} /> :
      <Hoja titulo={`Agregar del catálogo de ${nombre}`} etiquetaCerrar="Cerrar catálogo" onCerrar={cerrar} abridor={hoja.abridor} alternativa={focoAlternativo}>
        {catalogo.fallo || catalogo.datos ? <p role="alert">No pudimos actualizar el catálogo. <button type="button" className={styles.boton}
          onClick={() => void refrescarCatalogo()}>Reintentar</button></p> : <p role="status">Cargando el catálogo…</p>}
      </Hoja>)}
    {hoja?.tipo === 'carga' && <CargaRapida {...marco} abridor={hoja.abridor} vendedorModerado={nombre} alAire={alAire} stream={null}
      userId={usuario} obtenerLiveId={async () => ({ ok: true, id: liveId })} onCerrar={cerrar}
      servicios={servicios && { subir: servicios.subir, crear: async (entrada) => {
        const r = await servicios.crear(entrada);
        if (montado.current && !r.ok && sinPermiso(r.codigo)) permisoPerdido();
        return r;
      } }} onCreado={(p) => { setAviso(`${p.titulo} se agregó al final de la lista.`); void refrescarLista(); }} />}
  </section>;
}
