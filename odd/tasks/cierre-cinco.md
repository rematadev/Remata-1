# Cinco arreglos de cierre

Rama `fix/cierre-cinco` en `.worktrees/lives-tags`, desde `dac2e04` (publicado) más un commit de notas.
No publicar: mostrárselo al usuario y pedir permiso antes de tocar la base real o `main`.

## Specs

Lo anotado en `BACKLOG.md`, textual, y la regla que lo cierra. Las reglas marcadas (P) son propuestas del asistente, a informar al mostrarlo.

- S1. «La base revisa estado, pujas, ganador y precio inicial, pero no la duración, la moneda ni `precio_reserva`; un producto nuevo puede entrar con cualquier estado.» Para altas directas de clientes (`anon`, `authenticated`):
  - S1a. La subasta dura exactamente una de las siete opciones del formulario: 1h, 3h, 6h, 12h, 1d, 3d, 7d. (P)
  - S1b. Una `activa` empieza ahora, con 5 minutos de tolerancia para cada lado. Una `programada` sigue permitida, pero no puede empezar en el pasado. (P)
  - S1c. La moneda es `BOB` en la subasta y en el producto; `precio_reserva` va vacío.
  - S1d. Un producto nuevo entra solo como `borrador` o `en_subasta`. Un cliente tampoco puede cambiar la moneda a otra.
  - S1e. Siguen funcionando igual: `publicar_subasta`, `publicar_borrador`, reiniciar tras una pausa, `republicar_devuelto` y la carga de los lives. Una fila vieja con otra moneda se puede seguir actualizando y cerrando (nada de `CHECK` en la tabla).
- S2. «El reenvío de código dice "te enviamos un código" aunque se haya llegado al límite.»
  - S2a. Al ingresar con contraseña correcta y celular sin confirmar, si se llegó al límite no se dice que se envió un código: se dice que pidió muchos seguidos y que espere. No se afirma que haya un código anterior.
  - S2b. En el paso del código por SMS del ingreso, llegar al límite se dice con claridad, no como falla general.
  - S2c. Recuperar contraseña y `/auth/celular` siguen dando el mismo mensaje exista o no la cuenta y se haya llegado o no al límite. Se agrega para todos la misma frase fija: si no llega, esperar unos minutos antes de pedir otro. (P)
- S3. «Una subasta que falla al cerrarse se reintenta cada minuto, sin marca de error ni tope por vuelta.»
  - S3a. Cada falla queda anotada: subasta, código del error, restricción, intentos, última vez y próximo intento. Sin datos personales. Se borra sola cuando la subasta cierra.
  - S3b. Los reintentos se espacian: 1, 5, 15 y 60 minutos, y después cada hora. Nunca se abandona. Abrir la página respeta la misma espera. (P)
  - S3c. Cada vuelta procesa hasta 200 subastas. Las que fallan o están frenadas nunca dejan sin turno a las demás. (P)
  - S3d. Quien administra Remata las ve en `/admin`. Nadie más puede leerlas. Sin fallas no aparece nada que moleste.
- S4. «Un guardado de tags cortado por tiempo podría llegar después de uno más nuevo.»
  - S4a. Un guardado viejo que llega tarde se rechaza y no cambia nada. Queda siempre la última elección de quien vende.
  - S4b. La web ya publicada, que llama sin versión, sigue funcionando.
  - S4c. Con dos equipos a la vez queda el último que guardó. (P)
- S5. «Faltan pruebas de envío en los formularios de datos y de ingreso»: completar-perfil, completar-datos, crear-acceso, registro, verificar, celular, recuperar, los dos de código, nueva-contrasena, actualizar-contrasena e ingreso. Cada una comprueba qué se manda, qué se ve si la acción falla y que no se envía dos veces.

## Tasks

- [ ] T1. S1, controles al crear. Commit propio.
- [ ] T2. S2, mensaje del límite. Commit propio.
- [ ] T3. S3, cierres con falla. Commit propio.
- [ ] T4. S4, tags. Después de T3: la base de prueba es una sola. Commit propio.
- [ ] T5. S5, pruebas de formularios. Commit propio.
- [ ] T6. Controles completos, recorrido en el navegador, verificación independiente y mostrárselo al usuario.

## Log

- L1 (2026-12-31). El usuario: «Que es mejor? hacer push y merge al main o arreglar los 5 puntos y hacer el push.» Se le recomendó arreglar, mostrar y publicar una sola vez. Respondió: «si».
