export type Seccion = {
  titulo: string;
  parrafos: string[];
  /** Solo se muestra con los pagos prendidos ('con') o apagados ('sin'). */
  pagos?: 'con' | 'sin';
};

export type Documento = { titulo: string; secciones: Seccion[] };

export const seccionesVisibles = (documento: Documento, pagosActivos: boolean) =>
  documento.secciones.filter((s) => !s.pagos || s.pagos === (pagosActivos ? 'con' : 'sin'));

export const TERMINOS: Documento = {
  titulo: 'Términos de Servicio',
  secciones: [
    {
      titulo: 'Qué es Remata',
      parrafos: [
        'Remata es una plataforma para vender y comprar entre personas con subastas y ventas en vivo (lives). Quien vende es la persona que publica, no Remata.',
        'Responsabilidades de Remata y de cada persona: [a revisar por un abogado].',
      ],
    },
    {
      titulo: 'Tu cuenta',
      parrafos: [
        'Te registrás con un nombre de usuario, una contraseña y tu número de celular, que verificás con un código por SMS. Lo que se hace desde tu cuenta queda a tu nombre.',
        'Edad mínima y quién puede usar Remata: [a revisar por un abogado].',
      ],
    },
    {
      titulo: 'Subastas',
      parrafos: [
        'Al terminar la subasta, la puja más alta gana. La puja es vinculante: el precio con el que se gana es el que vale y no se cambia después.',
        'Un producto que queda en "Sin publicar" 7 días sin actividad se archiva. No se borra: lo podés recuperar desde "Mis publicaciones".',
      ],
    },
    {
      titulo: 'Lives',
      parrafos: [
        'En un live no hay pujas: la primera persona que toca "Comprar" reserva el producto al precio que ve, y tiene 15 minutos para completar la compra. Si el tiempo vence, el producto vuelve a la venta.',
        'El vendedor puede sumar moderadores para ayudar con el chat y los productos.',
      ],
    },
    {
      titulo: 'Pagos',
      pagos: 'sin',
      parrafos: [
        'Por ahora Remata no cobra ni guarda la plata de las compras. El pago se arregla directamente entre quien compra y quien vende. En un live, quien vende confirma que recibió el pago.',
      ],
    },
    {
      titulo: 'Pagos y retención',
      pagos: 'con',
      parrafos: [
        'Las compras se pagan con QR. Quien gana una subasta tiene 24 horas para pagar; si no paga, la compra se cancela y quien vende puede volver a publicar el producto.',
        'La plata queda retenida y se le paga a quien vende, menos la comisión, cuando quien compra confirma que recibió el producto o cuando Remata lo decide al revisar el caso. No se libera sola.',
        'Si el producto no llegó o llegó con un problema, se puede frenar el pago mientras la plata siga retenida y Remata revisa el caso. Arrepentirse no es un motivo de reclamo.',
        'Plazos, devoluciones y condiciones para retener dinero: [a revisar por un abogado].',
      ],
    },
    {
      titulo: 'Entrega',
      parrafos: [
        'La entrega la arreglan las dos personas. Remata no hace envíos, no los cobra y no participa de lo que acuerden.',
        'Quien vende puede publicar días, horarios y lugares de entrega, que son visibles para cualquiera. También pueden coordinar por WhatsApp.',
      ],
    },
    {
      titulo: 'Calificaciones',
      parrafos: ['Quien gana una subasta puede calificar a quien se la vendió, una sola vez. La calificación es pública y no se puede cambiar.'],
    },
    {
      titulo: 'Moderación',
      parrafos: [
        'Remata puede suspender cuentas y pausar ventas. En los lives, quien vende y sus moderadores pueden ocultar mensajes del chat.',
        'Motivos, avisos y cómo apelar: [a revisar por un abogado].',
      ],
    },
    {
      titulo: 'Qué no se puede publicar',
      parrafos: ['La lista de artículos prohibidos todavía no está definida [a revisar por un abogado].'],
    },
    {
      titulo: 'Cambios y reclamos',
      parrafos: ['Cambios a estos términos, ley aplicable y cómo resolver desacuerdos: [a revisar por un abogado].'],
    },
  ],
};

export const PRIVACIDAD: Documento = {
  titulo: 'Política de Privacidad',
  secciones: [
    {
      titulo: 'Qué datos guardamos',
      parrafos: [
        'Los de tu cuenta: nombre de usuario, contraseña, celular y lo que completes en tu perfil (nombre, apellido, correo, ciudad, zona y foto).',
        'Los de tu actividad: publicaciones y sus fotos, pujas, reservas, compras, calificaciones, mensajes en el chat de los lives, días y lugares de entrega y reclamos.',
      ],
    },
    {
      titulo: 'Qué ven otras personas',
      parrafos: [
        'Tus publicaciones, calificaciones, lugares de entrega y datos de perfil como tu nombre, ciudad, zona y foto. Tu celular aparece en tu perfil y tienda solo si elegís mostrarlo.',
        'Las fotos de los productos se pueden ver con el enlace exacto, aunque el producto todavía no esté publicado.',
      ],
    },
    {
      titulo: 'Tu WhatsApp en una compra',
      pagos: 'con',
      parrafos: ['Cuando una compra está pagada, quien compra y quien vende ven el número del otro para escribirse por WhatsApp.'],
    },
    {
      titulo: 'Tu WhatsApp en una compra',
      pagos: 'sin',
      parrafos: ['Cuando ganás o vendés en una subasta, o se confirma una compra en un live, quien compra y quien vende ven el número del otro para escribirse por WhatsApp.'],
    },
    {
      titulo: 'Fotos para revisar un QR de cobro',
      pagos: 'con',
      parrafos: [
        'Si cargás un QR que está a nombre de otra persona, las dos personas mandan fotos del carnet y una foto sosteniéndolo. Son privadas: solo las ve quien revisa y queda registrado quién las abrió.',
        'Se borran cuando Remata decide, se apruebe o no. Queda guardado el resultado, quién lo aprobó y la fecha.',
        'Cuánto tiempo se guardan esos registros y las fotos de entregas y reclamos: [a revisar por un abogado].',
      ],
    },
    {
      titulo: 'Verificación de identidad',
      parrafos: [
        'Pedir "Verificado" es opcional. Para revisarlo mandás tres fotos: el anverso y el reverso de tu carnet y una selfie. Sirven solo para comprobar tu identidad.',
        'Las fotos son privadas: solo las ve el personal de Remata y queda registrado quién las abrió.',
        'Se borran cuando Remata decide, se apruebe o no, y también si cancelás el pedido, si se suspende tu cuenta o si subiste fotos y no las enviaste en 24 horas. Queda guardado el resultado, quién lo decidió y la fecha.',
        'El número de tu carnet no se guarda. Si se aprueba, guardamos una huella calculada a partir del número con una clave secreta: no muestra el número, pero permite reconocer si el mismo carnet se usa en otra cuenta, así que sigue siendo un dato ligado a vos. Se borra si dejás de estar verificado.',
        'Lo único público es si tu cuenta está verificada o no. El estado del pedido, el motivo de un rechazo y las fechas no se muestran a otras personas.',
      ],
    },
    {
      titulo: 'Cuántas personas ven un live o una subasta',
      parrafos: [
        'Contamos vistas sin armar perfiles. Si no iniciaste sesión, tu navegador guarda un número al azar para no contarte dos veces; si la iniciaste, se usa tu cuenta.',
        'El detalle se borra unos 30 días después de que termina el live o la subasta y queda solo el total.',
      ],
    },
    {
      titulo: 'Con qué servicios trabajamos',
      parrafos: [
        'Los SMS se envían con Twilio y los correos con Gmail, de Google. La aplicación está alojada en Vercel y la base de datos, las cuentas y las fotos en Supabase. El video de los lives lo transmite un servicio externo.',
        'Transferencia de datos fuera de Bolivia: [a revisar por un abogado].',
      ],
    },
    {
      titulo: 'Tus derechos',
      parrafos: ['Cómo pedir ver, corregir o borrar tus datos, y cuánto tiempo se conservan: [a revisar por un abogado].'],
    },
  ],
};
