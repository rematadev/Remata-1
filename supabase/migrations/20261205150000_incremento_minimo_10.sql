-- S10: el incremento mínimo de una subasta es obligatorio, al menos Bs 10 y múltiplo de 10
-- (se aceptan 10, 20, 50, 100; se rechaza 15). El formulario de publicar valida lo mismo.

alter table public.subastas
  alter column incremento_minimo set default 10;

-- NOT VALID: la regla se aplica a todo insert/update desde ahora, pero no revisa las filas
-- existentes. Así la migración no falla en una base remota que tenga subastas viejas con
-- incrementos de Bs 1-9 o no múltiplos de 10. Re-ejecutable: se borra antes de crearla.
alter table public.subastas
  drop constraint if exists subastas_incremento_minimo_chk;

alter table public.subastas
  add constraint subastas_incremento_minimo_chk
  check (incremento_minimo >= 10 and mod(incremento_minimo, 10) = 0)
  not valid;
