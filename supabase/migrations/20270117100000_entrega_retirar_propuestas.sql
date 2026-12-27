-- Se retira la vía anterior de la entrega: proponer y confirmar un horario, y marcar entregado con foto.
-- La web usa elegir_horario, cambiar_horario y marcar_entregado. Nada dentro de la base llama a estas
-- funciones, así que se borran en lugar de solo revocarlas.
-- No hay datos que migrar: una propuesta a medio confirmar no tiene las dos confirmaciones y
-- elegir_horario la reemplaza; las confirmadas se conservan y se marcan con marcar_entregado.

drop function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz);
drop function public.confirmar_entrega(uuid, integer);
-- Solo las llamaban las dos anteriores.
drop function moderacion.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz);
drop function moderacion.confirmar_entrega(uuid, integer);
drop function public.registrar_entrega(uuid, text);
