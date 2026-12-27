export type TipoAviso =
  | 'recordatorio' | 'costo' | 'costo_aprobado' | 'te_llego' | 'reclamo'
  | 'sin_envio' | 'horario_liberado' | 'horario_cambiado' | 'resuelto';

export type DatosAviso = {
  rol: 'comprador' | 'vendedor';
  titulo: string;
  orden_id: string;
  /** null en una venta de live. */
  subasta_id: string | null;
  horario?: string;
  costo?: number | string;
  paga?: 'comprador' | 'vendedor' | null;
  modalidad?: 'delivery' | 'pickup';
};

export type Aviso = { tipo: TipoAviso; datos: DatosAviso };

const MAXIMO = 160;

const enBolivia = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/La_Paz', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function fecha(iso: string | undefined, restarMinutos = 0) {
  const partes = Object.fromEntries(
    enBolivia.formatToParts(new Date(Date.parse(iso ?? '') - restarMinutos * 60_000)).map((p) => [p.type, p.value]),
  );
  return { dia: `${partes.day}/${partes.month}`, hora: `${partes.hour}:${partes.minute}` };
}

const bolivianos = (costo: number | string | undefined) => {
  const valor = Number(costo);
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(2).replace('.', ',');
};

// Antes y después del título. Sin á, í, ó ni ú: no están en GSM-7 y el SMS costaría el doble.
function frase({ tipo, datos }: Aviso): [string, string] {
  const vende = datos.rol === 'vendedor';
  switch (tipo) {
    case 'recordatorio': {
      const { hora } = fecha(datos.horario);
      if (datos.modalidad === 'pickup') {
        return vende ? ['retiran ', ` a las ${hora}. Miralo aca:`] : ['retiras ', ` a las ${hora}. Mira donde:`];
      }
      if (!vende) return ['', ` te llega a las ${hora}. Miralo aca:`];
      if (datos.paga === 'comprador') return ['', ` a las ${hora}. Carga cuanto cobra Yango:`];
      if (datos.paga === 'vendedor') return ['', ` sale a las ${hora}. Pedi el Yango aca:`];
      return ['entregas ', ` a las ${hora}. Miralo aca:`];
    }
    case 'costo':
      return ['', `: pagas Bs ${bolivianos(datos.costo)} al Yango. Aproba antes de ${fecha(datos.horario).hora}:`];
    case 'costo_aprobado':
      return ['Yango de ', ` aprobado. Pedilo desde las ${fecha(datos.horario, 15).hora}:`];
    case 'te_llego':
      return ['¿te llego ', '? Respondenos aca:'];
    case 'reclamo':
      return ['hay un reclamo por ', '. Entra a verlo:'];
    case 'sin_envio':
      return vende ? ['no salio el envio de ', '. Miralo aca:'] : ['no salio ', '. Elegi otro horario aca:'];
    case 'horario_liberado':
      return ['sin pago, ', ' quedo sin horario. Miralo aca:'];
    case 'horario_cambiado': {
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
