# Tags y buscador de lives

Estado: en curso (2026-12-28). Rama `feat/lives-tags`, desde `main` (`391926e`), en una copia aparte de la carpeta.
El algoritmo para ordenar lives y subastas es una etapa posterior: acá solo queda anotado lo decidido.

## Specs

- S1. Del usuario: "que alguien antes de hacer su Streaming. Ejemplo ponga que va a vender ropa de bebé artículo bebé la palabra bebé, cosa de que la persona que esté buscando ese tipo de de artículos pueda buscar bebé y ese Life sea uno de los que le salga al comienzo, no por temas de interés". El resultado depende solo de lo buscado, nunca de quién busca.
- S2. Del usuario: "Los tags son opcionales, pero hay que tener una nota que ayudan a tener visibilidad correcta con el público". Se puede salir en vivo sin tags y la nota siempre se ve junto al campo.
- S3. Hasta 5 tags por live, de 2 a 30 caracteres: letras, números y espacios. Se cargan al preparar y se pueden cambiar en vivo. Solo los cambia el vendedor.
- S4. "Bebé", "bebe", "bebés" y "#BEBE" son lo mismo: no se repiten en un live y se encuentran entre sí. Se muestra lo que escribió el vendedor, sin el "#".
- S5. Remata sugiere tags según los productos cargados.
- S6. La búsqueda mira los lives al aire. Orden: primero por tag, después por título, al final por producto (título o subcategoría). Dentro de cada grupo, el más reciente primero, hasta que exista el algoritmo.
- S7. Hay palabras bloqueadas, y Remata puede quitar un tag falso. El vendedor no lo puede volver a poner en ese live.
- S8. La búsqueda no se limita a los 20 lives que carga el feed.
- S9. Quien busca en `/subastas` también ve arriba los lives al aire que coinciden, porque hoy es el buscador que usa la gente.

## Contrato entre base y web

Migración `supabase/migrations/20270122100000_lives_tags.sql` (la `20270121100000` es de la rama de ingreso por SMS). Pruebas en `60_lives_tags.test.sql`.

- `public.live_tags(live_id, clave, tag, orden)`, clave primaria `(live_id, clave)`. Se lee si se puede leer el live. Solo se escribe por función.
- `public.palabras_busqueda(p_texto text) returns text[]`: mismo resultado que `palabrasBusqueda` en `apps/web/lib/lives/tags.ts`. `clave` son esas palabras unidas con un espacio.
- `public.guardar_tags_live(p_live_id uuid, p_tags text[])` → `{ok:true, tags:[texto en orden]}`. Reemplaza la lista; los repetidos se juntan. Solo el vendedor, con el live en `preparando` o `en_vivo`. Errores `{ok:false, codigo, error}`: los comunes de los lives, más `TAGS_INVALIDOS`, `TAG_BLOQUEADO` y `TAG_RETIRADO`. Si falla no cambia nada.
- `public.buscar_lives(p_q text) returns table(live_id uuid, grupo smallint)`: para `anon` y `authenticated`, solo lives `en_vivo`, ya ordenados, hasta 50. Todas las palabras buscadas tienen que aparecer: grupo 1 si alcanzan los tags del live, 2 si hace falta el título, 3 si hacen falta sus productos (título o subcategoría, sin vendidos ni quitados). Dentro del grupo, `iniciado_en` más reciente. Texto vacío, ninguna fila.
- `public.listar_tags_admin()` → `{ok:true, lives:[{live_id, titulo, vendedor, tags:[{clave, tag}]}]}` con los lives al aire que tienen tags; `public.quitar_tag_live(p_live_id uuid, p_clave text)` → `{ok:true}`. Las dos solo para administradores (`NO_AUTORIZADO`). Quitar deja registro de quién y cuándo, y ese tag no se puede volver a poner en ese live.

## Tasks

- [x] T1 · Base: tags, palabras bloqueadas, búsqueda y retiro por Remata (S1, S3, S4, S6, S7, S8)
- [x] T2 · Estudio: campo de tags con nota y sugerencias, al preparar y en vivo (S2 a S5)
- [x] T3 · Feed: buscador de lives y tags visibles (S1, S4, S6, S8)
- [x] T4 · Administración: quitar un tag (S7)
- [x] T5 · Pruebas completas y recorrido en Chrome

## Algoritmo: decidido, sin aplicar

- El usuario pidió: "no apliques nada de este plan, primero decírmelo para ver cómo hacemos sobre todo el tema algoritmo".
- "Me parece bien 2-1-1": de cada 4 lugares, 2 para lo que más vende, 1 para vendedores nuevos y 1 para lo que menos se mostró.
- "Si para ambas": vale para lives y subastas. Falta acordar la fórmula de subastas, donde también cuenta cuánto falta para que terminen.
- Antes hay que registrar vistas: `odd/tasks/vistas.md`.

### Fórmula para subastas (aprobada el 2026-12-28, sin aplicar)

Hoy `/subastas` muestra primero la que termina antes. De cada 4 lugares:

- 2 para lo que más se vende: personas distintas que pujaron sobre personas que la vieron, sumado a cuánto se vende su subcategoría. Suma un poco más si termina en menos de 24 horas.
- 1 para vendedores nuevos: menos de 3 ventas pagadas. Va primero la menos vista.
- 1 para lo que menos se mostró: menos personas la vieron. Si empatan, la que termina antes.

Si un grupo no tiene subastas, su lugar pasa al siguiente. No van dos seguidas del mismo vendedor si hay otras. El vendedor no suma pujas ni vistas propias. No se aplica al buscar ni al elegir un orden. Primero se registran las vistas unas dos semanas y después se cambia el orden.

## Log

- L1. 2026-12-28, pedido del usuario: "Necesito que vaya haciendo un plan para integrar un tema de tax para que alguien antes de hacer su Streaming. Ejemplo ponga que va a vender ropa de bebé artículo bebé la palabra bebé, cosa de que la persona que esté buscando ese tipo de de artículos pueda buscar bebé y ese Life sea uno de los que le salga al comienzo, no por temas de interés. Después quiero saber qué tan complejo es hacer un algoritmo para mostrar las cosas que se están vendiendo mucho un poco más también intentar siempre potenciar a los a los que tienen pocos virus o son nuevos, no dándole prioridad a ello, pero que todo se han visto que no quede nadie sin verse como pasa ahora en las otras redes sociales no apliques nada de este plan, primero decírmelo para ver cómo hacemos sobre todo el tema algoritmo lo de los taxes podemos ir implementándolo y son TAGS no taxes"
- L2. 2026-12-28, respuesta del usuario: "1. Los tags son opcionales, pero hay que tener una nota que ayudan a tener visibilidad correcta con el público 2. Me parece bien 2-1-1 3. Si para ambas"
- 2026-12-28: T1 a T5 terminadas, sin publicar. Base: 2502 pruebas. Web: 1706 pruebas, tipos, lint y compilación. Recorrido en Chrome: 10 pasos, sin errores, en 320, 390, 844x390 y 1280.
- La búsqueda compara palabras enteras: "beb" no encuentra "bebida". Con 300 lives y 1500 productos tarda unos 125 ms en la base de prueba.
- Los tags que cambian en vivo se ven en el feed al volver a cargar el live, no al instante. La búsqueda sí los toma enseguida.
- 2026-12-28: el usuario respondió "Si" a publicar los tags, a la fórmula de subastas y a registrar las vistas. Tags en la base real y en `main` (`8f2a4e7`).
