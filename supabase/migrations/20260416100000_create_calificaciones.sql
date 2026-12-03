-- =============================================================================
-- Migración: sistema de calificaciones y reputación
-- Permite calificar vendedores después de completar una orden.
-- 1 calificación por orden por usuario. Puntaje 1-5, comentario opcional.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tabla calificaciones
-- ---------------------------------------------------------------------------
create table if not exists public.calificaciones (
  id uuid primary key default gen_random_uuid(),
  orden_id text not null,              -- referencia a la subasta (hasta que exista tabla ordenes)
  autor_id uuid not null references public.usuarios(id) on delete cascade,
  destinatario_id uuid not null references public.usuarios(id) on delete cascade,
  puntaje smallint not null check (puntaje >= 1 and puntaje <= 5),
  comentario text check (char_length(comentario) <= 500),
  created_at timestamptz not null default now()
);

-- Solo 1 calificación por orden por autor
create unique index if not exists idx_calificaciones_orden_autor
  on public.calificaciones (orden_id, autor_id);

-- Buscar calificaciones de un destinatario (para reputación)
create index if not exists idx_calificaciones_destinatario
  on public.calificaciones (destinatario_id, created_at desc);

-- Buscar calificaciones de un autor (para "mis reseñas")
create index if not exists idx_calificaciones_autor
  on public.calificaciones (autor_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. RLS (Row Level Security)
-- ---------------------------------------------------------------------------
alter table public.calificaciones enable row level security;

-- Todos pueden ver calificaciones (perfil público del vendedor)
create policy "calificaciones_select_public"
  on public.calificaciones for select
  using (true);

-- Solo el autor puede insertar su calificación
create policy "calificaciones_insert_autor"
  on public.calificaciones for insert
  with check (auth.uid() = autor_id);

-- No se pueden actualizar ni eliminar calificaciones
-- (sin policies de update/delete = bloqueadas por RLS)

-- ---------------------------------------------------------------------------
-- 3. Función: obtener resumen de reputación de un usuario
-- ---------------------------------------------------------------------------
create or replace function public.obtener_reputacion(p_usuario_id uuid)
returns json
language plpgsql
security definer
as $$
declare
  v_promedio numeric;
  v_total_calificaciones int;
  v_total_ventas int;
  v_total_compras int;
  v_disputas int;
  v_insignia text;
  v_es_verificado boolean;
  v_recientes json;
begin
  -- Promedio y total de calificaciones recibidas
  select
    coalesce(round(avg(puntaje)::numeric, 1), 0),
    count(*)
  into v_promedio, v_total_calificaciones
  from public.calificaciones
  where destinatario_id = p_usuario_id;

  -- Total ventas = subastas finalizadas como vendedor
  select count(*)
  into v_total_ventas
  from public.subastas
  where vendedor_id = p_usuario_id
    and estado = 'finalizada';

  -- Total compras = subastas ganadas como comprador
  select count(*)
  into v_total_compras
  from public.subastas
  where ganador_id = p_usuario_id
    and estado = 'finalizada';

  -- Disputas (placeholder — siempre 0 hasta que exista sistema de disputas)
  v_disputas := 0;

  -- Insignia por ventas
  v_insignia := case
    when v_total_ventas >= 100 then 'elite'
    when v_total_ventas >= 50  then 'premium'
    when v_total_ventas >= 20  then 'destacado'
    when v_total_ventas >= 5   then 'activo'
    else 'nuevo'
  end;

  -- Verificación automática: 5+ ventas, 0 disputas, rating >= 4.0
  v_es_verificado := (
    v_total_ventas >= 5
    and v_disputas = 0
    and (v_total_calificaciones = 0 or v_promedio >= 4.0)
  );

  -- Últimas 8 calificaciones con datos del autor y del producto
  select coalesce(json_agg(row_to_json(r)), '[]'::json)
  into v_recientes
  from (
    select
      c.id,
      c.orden_id,
      c.autor_id,
      u.nombre_completo as autor_nombre,
      c.destinatario_id,
      c.puntaje,
      c.comentario,
      -- Buscar título del producto vía la subasta
      coalesce(
        (select p.titulo from public.productos p
         join public.subastas s on s.producto_id = p.id
         where s.id = c.orden_id
         limit 1),
        'Producto'
      ) as producto_titulo,
      c.created_at as creada_en
    from public.calificaciones c
    join public.usuarios u on u.id = c.autor_id
    where c.destinatario_id = p_usuario_id
    order by c.created_at desc
    limit 8
  ) r;

  return json_build_object(
    'usuarioId', p_usuario_id,
    'promedioCalificacion', case when v_total_calificaciones = 0 then null else v_promedio end,
    'totalCalificaciones', v_total_calificaciones,
    'totalVentas', v_total_ventas,
    'totalCompras', v_total_compras,
    'insignia', v_insignia,
    'esVerificado', v_es_verificado,
    'calificacionesRecientes', v_recientes
  );
end;
$$;
