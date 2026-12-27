export type TipoAviso = 'recordatorio' | 'te_llego' | 'reclamo' | 'horario_cambiado' | 'resuelto';

export type DatosAviso = {
  rol: 'comprador' | 'vendedor';
  titulo: string;
  orden_id: string;
  /** null en una venta de live. */
  subasta_id: string | null;
  /** Falta en `horario_cambiado` si pasó a coordinar por WhatsApp. */
  horario?: string;
};

export type Aviso = { tipo: TipoAviso; datos: DatosAviso };

const MAXIMO = 160;

const enBolivia = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/La_Paz', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function fecha(iso: string) {
  const partes = Object.fromEntries(enBolivia.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return { dia: `${partes.day}/${partes.month}`, hora: `${partes.hour}:${partes.minute}` };
}

// Antes y después del título. Sin á, í, ó ni ú: no están en GSM-7 y el SMS costaría el doble.
function frase({ tipo, datos }: Aviso): [string, string] {
  switch (tipo) {
    case 'recordatorio': {
      const { hora } = fecha(datos.horario!);
      return datos.rol === 'vendedor' ? ['entregas ', ` a las ${hora}. Miralo aca:`] : ['', ` te espera a las ${hora}. Mira donde:`];
    }
    case 'te_llego':
      return ['¿te llego ', '? Respondenos aca:'];
    case 'reclamo':
      return ['hay un reclamo por ', '. Entra a verlo:'];
    case 'horario_cambiado': {
      if (!datos.horario) return ['', ': quieren coordinar por WhatsApp. Miralo aca:'];
      const { dia, hora } = fecha(datos.horario);
      return ['', ` cambio al ${dia} ${hora}. Miralo aca:`];
    }
    case 'resuelto':
      return ['resolvimos lo de ', '. Entra a verlo:'];
  }
}

// El título lo escribe quien vende: solo letras, números y espacios, para que no entre un enlace.
function limpiarTitulo(titulo: string) {
  return [...titulo.normalize('NFC')]
    .map((c) => (/[A-Za-z0-9éÉñÑüÜ]/.test(c) ? c : c.normalize('NFD').replace(/\p{M}/gu, '')))
    .map((c) => (/^[A-Za-z0-9éÉñÑüÜ]$/.test(c) ? c : ' '))
    .join('')
    .replace(/ +/g, ' ')
    .trim();
}

/** Un solo SMS: si no entra se recorta el título, nunca el enlace. */
export function textoAviso(aviso: Aviso, urlBase: string): string {
  const { datos } = aviso;
  const ruta = datos.subasta_id ? `/ordenes/${datos.subasta_id}` : `/ordenes/live/${datos.orden_id}`;
  const [antes, despues] = frase(aviso);
  const inicio = `Remata: ${antes}`;
  const fin = `${despues} ${urlBase}${ruta}`;
  // Todo lo que se usa acá es del juego básico de GSM-7: un carácter, una unidad.
  const lugar = Math.max(0, MAXIMO - inicio.length - fin.length);
  const titulo = limpiarTitulo(datos.titulo).slice(0, lugar).trim()
    || (datos.rol === 'vendedor' ? 'tu venta' : 'tu compra');
  return `${inicio}${titulo}${fin}`;
}
