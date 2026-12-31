import { conLimite } from '../feed/con-limite';
import { agregarTag } from '../tags';
import type { FuenteEstudio, ResultadoTags } from './types';

export type EstadoTags = {
  tags: string[];
  /** Lo escrito y todavía sin agregar. */
  texto: string;
  /** false mientras no se sabe qué tiene guardado el live: cambiarlo lo pisaría. */
  listo: boolean;
  invalido: string;
  error: string;
  /** Rótulo del botón para reintentar, si corresponde. */
  reintento: string | null;
};

const SIN_GUARDAR: ResultadoTags = { ok: false, codigo: null, error: 'No pudimos completar la acción. Intentá de nuevo.' };

/** Choques de versión seguidos antes de dejar de insistir. */
const MAXIMO_CHOQUES = 5;

/** Guarda de a un pedido por vez y siempre termina con la última lista elegida. */
export function crearGuardadoTags(fuente: Pick<FuenteEstudio, 'tags' | 'guardarTags'>, alCambiar: (estado: EstadoTags) => void) {
  let liveId: string | null = null;
  let tags: string[] = [];
  let guardados = tags;
  let texto = '';
  let listo = true;
  let invalido = '';
  let error = '';
  /** Lo elegido antes de crear el live, o al salir en vivo, se conserva si no se guardó, para reintentar. */
  let conservar = false;
  let enviando = false;
  let generacion = 0;
  let version = 0;
  /** Algún pedido pudo haber dejado en la base algo distinto de lo confirmado. */
  let incierto = false;

  function estado(): EstadoTags {
    const reintento = !error ? null : !listo ? 'Reintentar leer los tags' : tags !== guardados ? 'Reintentar guardar los tags' : null;
    return { tags, texto, listo, invalido, error, reintento };
  }
  const avisar = () => alCambiar(estado());

  async function guardar() {
    if (enviando) return;
    if (!incierto && !tags.length && !guardados.length) guardados = tags;
    if (!liveId || tags === guardados) return;
    enviando = true;
    const mia = generacion;
    let choques = 0;
    while (tags !== guardados) {
      const enviados = tags;
      let salida: ResultadoTags;
      try {
        salida = await conLimite(fuente.guardarTags(liveId, enviados, version));
      } catch (e) {
        console.error('estudio: no se pudieron guardar los tags', e);
        salida = SIN_GUARDAR;
      }
      if (mia !== generacion) return;
      // El reenvío va acá y no en la fuente: un pedido abandonado no puede volver a mandar una lista vieja.
      if (!salida.ok && salida.codigo === 'TAGS_DESACTUALIZADOS' && salida.version !== undefined) {
        version = salida.version;
        incierto = true;
        if (++choques < MAXIMO_CHOQUES) continue;
        salida = SIN_GUARDAR;
      }
      choques = 0;
      // Sin código no se sabe si llegó: se conserva lo elegido.
      const sinRespuesta = !salida.ok && salida.codigo === null;
      if (sinRespuesta) incierto = true;
      if (salida.ok) {
        version = salida.version;
        incierto = false;
        guardados = salida.tags;
        if (tags === enviados) {
          tags = guardados;
          conservar = false;
        }
        error = '';
      } else if (tags === enviados) {
        error = conservar ? `No pudimos guardar tus tags. ${salida.error}` : salida.error;
        // Copia si hay dudas: queda pendiente y se ofrece guardar la lista confirmada.
        if (!conservar && !sinRespuesta) tags = incierto ? [...guardados] : guardados;
        break;
      }
      avisar();
    }
    enviando = false;
    avisar();
  }

  async function leer() {
    if (!liveId) return;
    listo = false;
    error = '';
    avisar();
    const mia = generacion;
    try {
      const leidos = await conLimite(fuente.tags(liveId));
      if (mia !== generacion) return;
      tags = guardados = leidos;
      listo = true;
    } catch (e) {
      console.error('estudio: no se pudieron leer los tags', e);
      if (mia !== generacion) return;
      error = 'No pudimos leer tus tags.';
    }
    avisar();
  }

  function cambiar(nuevos: string[]) {
    tags = nuevos;
    conservar = false;
    invalido = '';
    error = '';
    avisar();
    void guardar();
  }

  function agregar(valor: string): boolean {
    if (!listo) return false;
    const salida = agregarTag(tags, valor);
    if (salida.ok) cambiar(salida.tags);
    else {
      invalido = salida.error;
      avisar();
    }
    return salida.ok;
  }

  function reiniciar() {
    generacion += 1;
    liveId = null;
    tags = guardados = [];
    texto = invalido = error = '';
    listo = true;
    conservar = enviando = incierto = false;
    version = 0;
    avisar();
  }

  return {
    reiniciar,
    agregar,
    /** Las comas separan tags; lo que no se puede agregar queda escrito. */
    escribir(valor: string) {
      const partes = valor.split(',');
      const resto = partes.pop() ?? '';
      if (!partes.length) invalido = '';
      const rechazadas = partes.filter((parte) => parte.trim() && !agregar(parte));
      texto = [...rechazadas, resto].join(',');
      avisar();
    },
    agregarEscrito() {
      if (agregar(texto)) texto = '';
      avisar();
    },
    quitar(tag: string) {
      if (listo) cambiar(tags.filter((t) => t !== tag));
    },
    /** Agrega lo escrito si sirve; desde acá un fallo no descarta la lista. */
    alSalir() {
      if (texto.trim() && listo) {
        const salida = agregarTag(tags, texto);
        if (salida.ok) {
          texto = '';
          cambiar(salida.tags);
        }
      }
      conservar = true;
    },
    /** Repetirlo con el mismo live no hace nada: reintentar lo pide quien vende. */
    vincular(id: string) {
      if (id === liveId) return;
      if (liveId) reiniciar();
      liveId = id;
      // Lo elegido antes de que existiera el live reemplaza lo que hubiera.
      if (tags !== guardados && tags.length) {
        conservar = true;
        void guardar();
      } else void leer();
    },
    reintentar() {
      if (!listo) return void leer();
      error = '';
      avisar();
      void guardar();
    },
  };
}
