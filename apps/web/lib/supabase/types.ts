export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// Enums que mapean a los tipos de PostgreSQL
export type CondicionProducto =
  | 'nuevo_con_etiqueta'
  | 'nuevo_sin_etiqueta'
  | 'como_nuevo'
  | 'buen_estado'
  | 'aceptable'
  | 'para_reparar';

/** Lista fija de usuarios.ciudad (check usuarios_ciudad_chk), en el orden del selector. */
export const CIUDADES_BOLIVIA = [
  'Santa Cruz de la Sierra',
  'La Paz',
  'El Alto',
  'Cochabamba',
  'Sucre',
  'Oruro',
  'Potosí',
  'Tarija',
  'Trinidad',
  'Cobija',
] as const;

export type CiudadBolivia = (typeof CIUDADES_BOLIVIA)[number];

export type EstadoProducto =
  | 'borrador'
  | 'activo_precio_fijo'
  | 'en_subasta'
  | 'reservado'
  | 'vendido'
  | 'vendido_externamente'
  | 'archivado'
  | 'pausado';

export type EstadoSubasta =
  | 'programada'
  | 'activa'
  | 'pausada'
  | 'finalizada'
  | 'cancelada';

export type EstadoOrden =
  | 'pendiente_coordinacion'
  | 'coordinando'
  | 'pago_pendiente'
  | 'pago_confirmado'
  | 'en_camino'
  | 'entregado'
  | 'completada'
  | 'cancelada';

export type ModalidadEntrega = 'delivery' | 'pickup';

export type EstadoLive = 'preparando' | 'en_vivo' | 'finalizado';

export type EstadoInvitacionLive = 'pendiente' | 'aceptada' | 'anulada' | 'rechazada' | 'caducada';

export type EstadoLiveProducto = 'disponible' | 'reservado' | 'vendido';

export type EstadoReservaLive = 'abierta' | 'pagada' | 'liberada' | 'vencida' | 'cancelada';

export type Database = {
  public: {
    Tables: {
      calificaciones: {
        Row: {
          id: string;
          orden_id: string;
          autor_id: string;
          destinatario_id: string;
          puntaje: number;
          comentario: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          orden_id: string;
          autor_id: string;
          destinatario_id: string;
          puntaje: number;
          comentario?: string | null;
          created_at?: string;
        };
        Update: {
          puntaje?: number;
          comentario?: string | null;
        };
        Relationships: [];
      };
      categorias: {
        Row: {
          id: string;
          nombre: string;
          icono: string;
          orden: number;
          created_at: string;
        };
        Insert: {
          id: string;
          nombre: string;
          icono?: string;
          orden?: number;
          created_at?: string;
        };
        Update: {
          nombre?: string;
          icono?: string;
          orden?: number;
        };
        Relationships: [];
      };
      subcategorias: {
        Row: {
          id: string;
          categoria_id: string;
          nombre: string;
          orden: number;
          created_at: string;
        };
        Insert: {
          id: string;
          categoria_id: string;
          nombre: string;
          orden?: number;
          created_at?: string;
        };
        Update: {
          categoria_id?: string;
          nombre?: string;
          orden?: number;
        };
        Relationships: [];
      };
      coordinacion_entrega: {
        Row: {
          id: string;
          orden_id: string;
          modalidad: ModalidadEntrega;
          direccion: string | null;
          horario: string;
          propuesto_por: string;
          confirmado_comprador_en: string | null;
          confirmado_vendedor_en: string | null;
          revision: number;
          created_at: string;
          updated_at: string;
        };
        // Writes only through database functions (RLS has no write policies).
        Insert: {
          id?: string;
          orden_id: string;
          modalidad: ModalidadEntrega;
          direccion?: string | null;
          horario: string;
          propuesto_por: string;
          confirmado_comprador_en?: string | null;
          confirmado_vendedor_en?: string | null;
          revision?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          modalidad?: ModalidadEntrega;
          direccion?: string | null;
          horario?: string;
          propuesto_por?: string;
          confirmado_comprador_en?: string | null;
          confirmado_vendedor_en?: string | null;
          revision?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      ordenes: {
        Row: {
          id: string;
          /** null en las órdenes de un live: hay subasta_id o live_reserva_id, nunca ambos. */
          subasta_id: string | null;
          live_reserva_id: string | null;
          producto_id: string;
          vendedor_id: string;
          comprador_id: string;
          monto: number;
          comision: number;
          moneda: string;
          estado: EstadoOrden;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          subasta_id?: string | null;
          live_reserva_id?: string | null;
          producto_id: string;
          vendedor_id: string;
          comprador_id: string;
          monto: number;
          comision: number;
          moneda?: string;
          estado?: EstadoOrden;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          estado?: EstadoOrden;
          updated_at?: string;
        };
        Relationships: [];
      };
      productos: {
        Row: {
          id: string;
          tienda_id: string | null;
          vendedor_id: string;
          categoria_id: string;
          /** Tiene que pertenecer a categoria_id (FK compuesta a subcategorias). */
          subcategoria_id: string;
          titulo: string;
          descripcion: string;
          condicion: CondicionProducto;
          estado: EstadoProducto;
          precio_base: number;
          moneda: string;
          fotos: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          /** Opcional: si viene, la tienda tiene que ser del vendedor (23514). */
          tienda_id?: string | null;
          vendedor_id: string;
          categoria_id: string;
          subcategoria_id: string;
          titulo: string;
          descripcion?: string;
          condicion: CondicionProducto;
          estado?: EstadoProducto;
          precio_base: number;
          moneda?: string;
          fotos?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          tienda_id?: string | null;
          categoria_id?: string;
          subcategoria_id?: string;
          titulo?: string;
          descripcion?: string;
          condicion?: CondicionProducto;
          estado?: EstadoProducto;
          precio_base?: number;
          fotos?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      pujas: {
        Row: {
          id: string;
          subasta_id: string;
          comprador_id: string;
          monto: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          subasta_id: string;
          comprador_id: string;
          monto: number;
          created_at?: string;
        };
        Update: {
          monto?: number;
        };
        Relationships: [];
      };
      subastas: {
        Row: {
          id: string;
          producto_id: string;
          vendedor_id: string;
          estado: EstadoSubasta;
          precio_actual: number;
          precio_reserva: number | null;
          incremento_minimo: number;
          moneda: string;
          total_pujas: number;
          ganador_id: string | null;
          inicia_en: string;
          finaliza_en: string;
          finalizada_real_en: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          producto_id: string;
          vendedor_id: string;
          estado?: EstadoSubasta;
          precio_actual: number;
          precio_reserva?: number | null;
          incremento_minimo?: number;
          moneda?: string;
          total_pujas?: number;
          ganador_id?: string | null;
          inicia_en: string;
          finaliza_en: string;
          finalizada_real_en?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          estado?: EstadoSubasta;
          precio_actual?: number;
          incremento_minimo?: number;
          total_pujas?: number;
          ganador_id?: string | null;
          finaliza_en?: string;
          finalizada_real_en?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      tiendas: {
        Row: {
          id: string;
          usuario_id: string;
          slug: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          usuario_id: string;
          slug: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          usuario_id?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      usuarios: {
        Row: {
          id: string;
          telefono: string | null;
          nombre_completo: string;
          es_vendedor: boolean;
          /** 3-20 caracteres [a-z0-9_], único. null en cuentas que todavía no lo eligieron. */
          nombre_usuario: string | null;
          /** 2-40: letras (acentos, ñ, ü), espacios, apóstrofo, guion. null en cuentas que todavía no lo cargaron. */
          nombre: string | null;
          apellido: string | null;
          /** Guardado en minúsculas, único. Nunca público. */
          email: string | null;
          ciudad: CiudadBolivia | null;
          /** Hasta 60 caracteres. */
          zona: string | null;
          /** Si true, perfiles_publicos expone el telefono. */
          mostrar_telefono: boolean;
          /** Ruta en el bucket fotos-perfil. */
          foto_perfil: string | null;
          /** Login con una contraseña que no cumple la regla: tiene que cambiarla. Solo service_role o marcar_contrasena_actualizada() lo cambian. */
          debe_cambiar_contrasena: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          telefono?: string | null;
          /** Con nombre y apellido, la base lo recalcula como `nombre apellido`. */
          nombre_completo: string;
          es_vendedor?: boolean;
          nombre_usuario?: string | null;
          nombre?: string | null;
          apellido?: string | null;
          email?: string | null;
          ciudad?: CiudadBolivia | null;
          zona?: string | null;
          mostrar_telefono?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          telefono?: string | null;
          nombre_completo?: string;
          es_vendedor?: boolean;
          nombre_usuario?: string | null;
          nombre?: string | null;
          apellido?: string | null;
          email?: string | null;
          ciudad?: CiudadBolivia | null;
          zona?: string | null;
          mostrar_telefono?: boolean;
          foto_perfil?: string | null;
          /** Solo service_role (el cliente no puede cambiarlo). */
          debe_cambiar_contrasena?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      lives: {
        Row: {
          id: string;
          vendedor_id: string;
          titulo: string;
          estado: EstadoLive;
          playback_url: string | null;
          producto_mostrado_id: string | null;
          mensajes_ocultos: string[];
          iniciado_en: string | null;
          finalizado_en: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          vendedor_id: string;
          titulo: string;
          estado?: EstadoLive;
          playback_url?: string | null;
          producto_mostrado_id?: string | null;
          mensajes_ocultos?: string[];
          iniciado_en?: string | null;
          finalizado_en?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          vendedor_id?: string;
          titulo?: string;
          estado?: EstadoLive;
          playback_url?: string | null;
          producto_mostrado_id?: string | null;
          mensajes_ocultos?: string[];
          iniciado_en?: string | null;
          finalizado_en?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      /** Secretos del canal de video: solo service_role. */
      live_canales: {
        Row: {
          live_id: string;
          channel_arn: string;
          stream_key: string;
          ingest_endpoint: string;
          limpieza_fallida_en: string | null;
          created_at: string;
        };
        Insert: {
          live_id: string;
          channel_arn: string;
          stream_key: string;
          ingest_endpoint: string;
          limpieza_fallida_en?: string | null;
          created_at?: string;
        };
        Update: {
          live_id?: string;
          channel_arn?: string;
          stream_key?: string;
          ingest_endpoint?: string;
          limpieza_fallida_en?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_canales_live_id_fkey';
            columns: ['live_id'];
            isOneToOne: true;
            referencedRelation: 'lives';
            referencedColumns: ['id'];
          },
        ];
      };
      /** Solo se escribe con guardar_tags_live() y quitar_tag_live(). */
      live_tags: {
        Row: {
          live_id: string;
          clave: string;
          tag: string;
          orden: number;
        };
        Insert: {
          live_id: string;
          clave: string;
          tag: string;
          orden: number;
        };
        Update: {
          live_id?: string;
          clave?: string;
          tag?: string;
          orden?: number;
        };
        Relationships: [];
      };
      live_productos: {
        Row: {
          id: string;
          live_id: string;
          producto_id: string;
          precio: number;
          moneda: string;
          estado: EstadoLiveProducto;
          orden: number;
          salio_en: string | null;
          quitado_en: string | null;
          vence_en: string | null;
          comprador_nombre: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          live_id: string;
          producto_id: string;
          precio: number;
          moneda?: string;
          estado?: EstadoLiveProducto;
          orden: number;
          salio_en?: string | null;
          quitado_en?: string | null;
          vence_en?: string | null;
          comprador_nombre?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          live_id?: string;
          producto_id?: string;
          precio?: number;
          moneda?: string;
          estado?: EstadoLiveProducto;
          orden?: number;
          salio_en?: string | null;
          quitado_en?: string | null;
          vence_en?: string | null;
          comprador_nombre?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      live_moderadores: {
        Row: {
          id: string;
          live_id: string;
          usuario_id: string;
          puede_chat: boolean;
          puede_productos: boolean;
          puede_vendido: boolean;
          alta_en: string;
          quitado_en: string | null;
        };
        Insert: {
          id?: string;
          live_id: string;
          usuario_id: string;
          puede_chat: boolean;
          puede_productos: boolean;
          puede_vendido: boolean;
          alta_en?: string;
          quitado_en?: string | null;
        };
        Update: {
          id?: string;
          live_id?: string;
          usuario_id?: string;
          puede_chat?: boolean;
          puede_productos?: boolean;
          puede_vendido?: boolean;
          alta_en?: string;
          quitado_en?: string | null;
        };
        Relationships: [];
      };
      live_invitaciones: {
        Row: {
          id: string;
          live_id: string;
          destinatario_id: string | null;
          token: string | null;
          nota: string | null;
          puede_chat: boolean;
          puede_productos: boolean;
          puede_vendido: boolean;
          estado: EstadoInvitacionLive;
          created_at: string;
          resuelta_en: string | null;
        };
        Insert: {
          id?: string;
          live_id: string;
          destinatario_id?: string | null;
          token?: string | null;
          nota?: string | null;
          puede_chat: boolean;
          puede_productos: boolean;
          puede_vendido: boolean;
          estado?: EstadoInvitacionLive;
          created_at?: string;
          resuelta_en?: string | null;
        };
        Update: {
          id?: string;
          live_id?: string;
          destinatario_id?: string | null;
          token?: string | null;
          nota?: string | null;
          puede_chat?: boolean;
          puede_productos?: boolean;
          puede_vendido?: boolean;
          estado?: EstadoInvitacionLive;
          created_at?: string;
          resuelta_en?: string | null;
        };
        Relationships: [];
      };
      live_avisos: {
        Row: {
          id: string;
          live_id: string;
          vendedor_id: string;
          reserva_id: string;
          tipo: 'compra' | 'pago' | 'cancelacion' | 'venta' | 'pago_qr';
          titulo: string;
          comprador_nombre: string | null;
          precio: number;
          moneda: string;
          created_at: string;
        };
        /** Solo la escribe la base, con cada cambio de una reserva. */
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      live_actividad: {
        Row: {
          id: string;
          live_id: string;
          actor_id: string;
          accion: string;
          live_producto_id: string | null;
          producto_id: string | null;
          mensaje_id: string | null;
          moderador_id: string | null;
          invitacion_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          live_id: string;
          actor_id: string;
          accion: string;
          live_producto_id?: string | null;
          producto_id?: string | null;
          mensaje_id?: string | null;
          moderador_id?: string | null;
          invitacion_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          live_id?: string;
          actor_id?: string;
          accion?: string;
          live_producto_id?: string | null;
          producto_id?: string | null;
          mensaje_id?: string | null;
          moderador_id?: string | null;
          invitacion_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      live_mensajes: {
        Row: {
          id: string;
          live_id: string;
          usuario_id: string;
          autor_nombre: string;
          autor_foto: string | null;
          texto: string;
          /** anon y authenticated no pueden leer usuario_id: usar es_vendedor. */
          es_vendedor: boolean;
          es_moderador: boolean;
          oculto_en: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          live_id: string;
          usuario_id: string;
          autor_nombre: string;
          texto: string;
          es_vendedor?: boolean;
          es_moderador?: boolean;
          oculto_en?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          live_id?: string;
          usuario_id?: string;
          autor_nombre?: string;
          texto?: string;
          es_vendedor?: boolean;
          es_moderador?: boolean;
          oculto_en?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      live_reservas: {
        Row: {
          id: string;
          live_id: string;
          live_producto_id: string;
          producto_id: string;
          subasta_id: string | null;
          vendedor_id: string;
          comprador_id: string;
          precio: number;
          moneda: string;
          estado: EstadoReservaLive;
          vence_en: string;
          pago_reportado_en: string | null;
          resuelta_en: string | null;
          /** Se le permitió volver a comprar este producto en el mismo live. */
          rehabilitada_en: string | null;
          producto_estado_previo: EstadoProducto;
          subasta_estado_previo: EstadoSubasta | null;
          tiempo_restante: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          live_id: string;
          live_producto_id: string;
          producto_id: string;
          subasta_id?: string | null;
          vendedor_id: string;
          comprador_id: string;
          precio: number;
          moneda: string;
          estado?: EstadoReservaLive;
          vence_en: string;
          pago_reportado_en?: string | null;
          resuelta_en?: string | null;
          producto_estado_previo: EstadoProducto;
          subasta_estado_previo?: EstadoSubasta | null;
          tiempo_restante?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          live_id?: string;
          live_producto_id?: string;
          producto_id?: string;
          subasta_id?: string | null;
          vendedor_id?: string;
          comprador_id?: string;
          precio?: number;
          moneda?: string;
          estado?: EstadoReservaLive;
          vence_en?: string;
          pago_reportado_en?: string | null;
          resuelta_en?: string | null;
          producto_estado_previo?: EstadoProducto;
          subasta_estado_previo?: EstadoSubasta | null;
          tiempo_restante?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      avisos_postores: {
        Row: {
          id: string;
          usuario_id: string;
          subasta_id: string;
          producto_id: string;
          mensaje: string;
          leido_en: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          usuario_id: string;
          subasta_id: string;
          producto_id: string;
          mensaje: string;
          leido_en?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          usuario_id?: string;
          subasta_id?: string;
          producto_id?: string;
          mensaje?: string;
          leido_en?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      /** Perfil público de cualquier usuario, sin email (lee aunque el RLS de usuarios sea solo fila propia). */
      perfiles_publicos: {
        Row: {
          id: string;
          nombre_completo: string;
          es_vendedor: boolean;
          /** Solo si el usuario eligió mostrarlo (mostrar_telefono); null si no. */
          telefono: string | null;
          ciudad: CiudadBolivia | null;
          zona: string | null;
          foto_perfil: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      reservar_finalizacion_alta: {
        Args: { p_usuario_id: string; p_operacion: string; p_liberar: boolean };
        Returns: boolean;
      };
      necesita_alta_sms: {
        Args: { p_telefono: string };
        Returns: boolean;
      };
      iniciar_desafio_login: {
        Args: { p_usuario_id: string; p_desafio: string; p_equipo: string; p_recordar: boolean; p_mantener: boolean; p_debil: boolean; p_destino: string };
        Returns: string;
      };
      consultar_desafio_login: {
        Args: { p_desafio: string };
        Returns: { usuario_id: string; telefono: string }[];
      };
      consumir_desafio_login: {
        Args: { p_desafio: string; p_usuario_id: string; p_equipo: string };
        Returns: { recordar: boolean; mantener: boolean; debil: boolean; destino: string }[];
      };
      aprobar_sesion_login: {
        Args: { p_usuario_id: string; p_sesion_id: string };
        Returns: boolean;
      };
      cuenta_habilitada_recuperacion: {
        Args: { p_usuario_id: string };
        Returns: boolean;
      };
      crear_invitacion_live: {
        Args: { p_live_id: string; p_chat: boolean; p_productos: boolean; p_vendido?: boolean; p_nota?: string | null };
        Returns: Json;
      };
      volver_a_sumar_moderador_live: {
        Args: { p_live_id: string; p_usuario_id: string; p_chat?: boolean | null; p_productos?: boolean | null; p_vendido?: boolean | null; p_nota?: string | null };
        Returns: Json;
      };
      invitar_moderador_por_usuario_live: {
        Args: { p_live_id: string; p_nombre_usuario: string; p_chat: boolean; p_productos: boolean; p_vendido: boolean };
        Returns: Json;
      };
      listar_exmoderadores_live: {
        Args: { p_live_id: string };
        Returns: Json;
      };
      anular_invitacion_live: {
        Args: { p_invitacion_id: string };
        Returns: Json;
      };
      cambiar_permisos_invitacion_live: {
        Args: { p_invitacion_id: string; p_chat: boolean; p_productos: boolean; p_vendido: boolean };
        Returns: Json;
      };
      cambiar_permisos_moderador_live: {
        Args: { p_live_id: string; p_usuario_id: string; p_chat: boolean; p_productos: boolean; p_vendido: boolean };
        Returns: Json;
      };
      quitar_moderador_live: {
        Args: { p_live_id: string; p_usuario_id: string };
        Returns: Json;
      };
      salir_como_moderador_live: {
        Args: { p_live_id: string };
        Returns: Json;
      };
      ver_invitacion_live: {
        Args: { p_token: string };
        Returns: Json;
      };
      listar_mis_invitaciones_live: {
        Args: Record<string, never>;
        Returns: Json;
      };
      aceptar_invitacion_live: {
        Args: { p_token?: string; p_invitacion_id?: string };
        Returns: Json;
      };
      rechazar_invitacion_live: {
        Args: { p_invitacion_id: string };
        Returns: Json;
      };
      listar_catalogo_moderacion_live: {
        Args: { p_live_id: string };
        Returns: Json;
      };
      listar_sin_recompra_live: {
        Args: { p_live_id: string };
        Returns: Json;
      };
      permitir_recompra_live: {
        Args: { p_reserva_id: string };
        Returns: Json;
      };
      listar_pagos_moderacion_live: {
        Args: { p_live_id: string };
        Returns: Json;
      };
      listar_productos_moderacion_live: {
        Args: { p_live_id: string };
        Returns: Json;
      };
      complete_vendedor_onboarding: {
        Args:
          | {
              p_nombre_completo: string;
              p_telefono: string;
              p_store_slug: string;
              p_nombre_usuario?: string | null;
            }
          | {
              /** Con nombre y apellido se ignora: la base usa `nombre apellido`. */
              p_nombre_completo: string;
              p_telefono: string;
              p_store_slug: string;
              p_nombre: string;
              p_apellido: string;
              /** Un email ya usado da 23505 "Ese email ya está en uso.". */
              p_email: string;
              p_nombre_usuario?: string | null;
              p_ciudad?: CiudadBolivia | null;
              p_zona?: string | null;
              /** null conserva el valor guardado (false en una cuenta nueva). */
              p_mostrar_telefono?: boolean | null;
            };
        Returns: {
          usuario_id: string;
          telefono: string;
          nombre_completo: string;
          es_vendedor: boolean;
          tienda_id: string;
          store_slug: string;
        }[];
      };
      establecer_nombre_usuario: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: Json;
      };
      /** Solo service_role: limpia usuarios.debe_cambiar_contrasena de p_usuario_id; llamar después de cambiar la contraseña. */
      marcar_contrasena_actualizada: {
        Args: {
          p_usuario_id: string;
        };
        Returns: undefined;
      };
      finalizar_subastas_vencidas: {
        Args: {
          p_subasta_id?: string | null;
        };
        Returns: number;
      };
      /** Live moderation check for the calling account; does not require a completed profile. */
      mi_cuenta_remata_habilitada: {
        Args: Record<never, never>;
        Returns: boolean;
      };
      nombre_usuario_disponible: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: boolean;
      };
      obtener_reputacion: {
        Args: {
          p_usuario_id: string;
        };
        Returns: Json;
      };
      procesar_puja: {
        Args: {
          p_subasta_id: string;
          p_comprador_id: string;
          p_monto: number;
        };
        Returns: Json;
      };
      /** Legacy (T2; la app usa reservar_intento_login). Solo service_role: hasta cuándo está bloqueado el login del usuario (5+ fallos en 15 min), o null. */
      login_bloqueado: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: string | null;
      };
      /** Legacy (T2; la app usa reservar_intento_login). Solo service_role: registra un login fallido del usuario (normalizado). */
      registrar_intento_fallido: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: undefined;
      };
      /**
       * Solo service_role: reserva un intento de login (cuenta como fallo hasta limpiar_intentos_login).
       * {"bloqueado": true, "hasta": timestamptz} con 5+ intentos en 15 min; si no {"bloqueado": false, "id": bigint}.
       */
      reservar_intento_login: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: Json;
      };
      /** Solo service_role / pg_cron (cada hora): borra intentos de login de más de 1 día; devuelve cuántos. */
      purgar_intentos_login: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      /** Solo service_role: borra solo el intento reservado con ese id (celular sin confirmar o falla temporal). */
      liberar_intento_login: {
        Args: {
          p_id: number;
        };
        Returns: undefined;
      };
      /** Solo service_role: borra los logins fallidos del usuario tras un login exitoso. */
      limpiar_intentos_login: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: undefined;
      };
      /** Solo service_role: teléfono de auth (E.164 sin +) del nombre de usuario, o null. */
      telefono_de_usuario: {
        Args: {
          p_nombre_usuario: string;
        };
        Returns: string | null;
      };
      crear_live: {
        Args: {
          p_titulo: string;
        };
        Returns: Json;
      };
      iniciar_live: {
        Args: {
          p_live_id: string;
        };
        Returns: Json;
      };
      finalizar_live: {
        Args: {
          p_live_id: string;
        };
        Returns: Json;
      };
      palabras_busqueda: {
        Args: { p_texto: string };
        Returns: string[];
      };
      guardar_tags_live: {
        Args: { p_live_id: string; p_tags: string[]; p_version?: number | null };
        Returns: Json;
      };
      /** Lives al aire ya ordenados; grupo 1 = tag, 2 = título, 3 = productos. */
      buscar_lives: {
        Args: { p_q: string };
        Returns: { live_id: string; grupo: number }[];
      };
      listar_tags_admin: {
        Args: Record<string, never>;
        Returns: Json;
      };
      quitar_tag_live: {
        Args: { p_live_id: string; p_clave: string; p_motivo?: string };
        Returns: Json;
      };
      recuperar_producto: {
        Args: { p_producto_id: string };
        Returns: Json;
      };
      publicar_borrador: {
        Args: {
          p_producto_id: string;
          p_titulo: string;
          p_descripcion: string;
          p_categoria_id: string;
          p_subcategoria_id: string;
          p_condicion: CondicionProducto;
          p_precio: number;
          p_incremento: number;
          p_duracion: '1h' | '3h' | '6h' | '12h' | '1d' | '3d' | '7d';
          p_fotos?: string[] | null;
        };
        Returns: Json;
      };
      publicar_subasta: {
        Args: {
          p_producto_id: string;
          p_titulo: string;
          p_descripcion: string;
          p_categoria_id: string;
          p_subcategoria_id: string;
          p_condicion: CondicionProducto;
          p_precio: number;
          p_incremento: number;
          p_duracion: '1h' | '3h' | '6h' | '12h' | '1d' | '3d' | '7d';
          p_fotos: string[];
        };
        Returns: Json;
      };
      agregar_producto_live: {
        Args: {
          p_live_id: string;
          p_producto_id: string;
          p_precio: number;
        };
        Returns: Json;
      };
      actualizar_precio_live: {
        Args: {
          p_live_producto_id: string;
          p_precio: number;
        };
        Returns: Json;
      };
      pasar_siguiente_live: {
        Args: {
          p_live_id: string;
          p_desde: string | null;
        };
        Returns: Json;
      };
      reordenar_productos_live: {
        Args: {
          p_live_id: string;
          p_ids: string[];
        };
        Returns: Json;
      };
      quitar_producto_live: {
        Args: {
          p_live_producto_id: string;
        };
        Returns: Json;
      };
      editar_producto_live: {
        Args: {
          p_live_producto_id: string;
          p_precio: number;
          p_descripcion: string;
        };
        Returns: Json;
      };
      crear_producto_live: {
        Args: {
          p_live_id: string;
          p_producto_id: string;
          p_titulo: string;
          p_precio: number;
          p_condicion: CondicionProducto;
          p_foto_path: string;
          p_descripcion?: string | null;
          p_mostrar?: boolean;
        };
        Returns: Json;
      };
      fotos_producto_huerfanas: {
        Args: {
          p_limite?: number;
        };
        Returns: string[];
      };
      mostrar_producto_live: {
        Args: {
          p_live_id: string;
          p_live_producto_id: string | null;
        };
        Returns: Json;
      };
      enviar_mensaje_live: {
        Args: {
          p_live_id: string;
          p_texto: string;
        };
        Returns: Json;
      };
      ocultar_mensaje_live: {
        Args: {
          p_mensaje_id: string;
        };
        Returns: Json;
      };
      reservar_producto_live: {
        Args: {
          p_live_producto_id: string;
          p_precio_visto: number;
        };
        Returns: Json;
      };
      reportar_pago_reserva: {
        Args: {
          p_reserva_id: string;
        };
        Returns: Json;
      };
      liberar_reserva: {
        Args: {
          p_reserva_id: string;
        };
        Returns: Json;
      };
      confirmar_pago_reserva: {
        Args: {
          p_reserva_id: string;
        };
        Returns: Json;
      };
      vencer_reservas_live: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      marcar_aviso_leido: {
        Args: {
          p_aviso_id: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      condicion_producto: CondicionProducto;
      estado_producto: EstadoProducto;
      estado_subasta: EstadoSubasta;
      estado_orden: EstadoOrden;
      modalidad_entrega: ModalidadEntrega;
      estado_live: EstadoLive;
      estado_invitacion_live: EstadoInvitacionLive;
      estado_live_producto: EstadoLiveProducto;
      estado_reserva_live: EstadoReservaLive;
    };
    CompositeTypes: Record<string, never>;
  };
};
