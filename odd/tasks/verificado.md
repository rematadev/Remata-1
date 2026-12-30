# Verificado por Remata

## Pedido del usuario

- «El verificado lo va hacer Remata cuando el usuario envie sus datos.»
- Aprobó (2026-12-29) pedir foto del carnet de los dos lados y una selfie, que solo vea Remata.
- Mostrárselo antes de publicarlo.

## Reglas

Las marcadas (P) son propuestas del asistente, a informar al mostrarlo.

- S1. Cualquier persona con celular confirmado, nombre y apellido cargados y cuenta sin restricción puede pedir la verificación desde su perfil. No depende de que los pagos estén activos. (P)
- S2. Manda tres fotos: carnet anverso, carnet reverso y selfie. No se le pide escribir ningún dato más. Cámara o galería, vista previa, se puede repetir cada una. Si falla la conexión no se pierde lo cargado.
- S3. Las fotos son privadas. Solo las abre quien administra Remata, por 5 minutos cada vez, y queda registrado quién las abrió. Ni la persona que las subió puede volver a bajarlas.
- S4. Las fotos se borran al decidir, tanto al aprobar como al rechazar, y también al cancelar, al suspender la cuenta o si se subieron y no se enviaron en 24 horas. Queda el resultado, quién lo decidió y la fecha. (Misma regla que ya rige para los carnets de cobros.)
- S5. Remata aprueba solo después de abrir las tres fotos y confirmar: el carnet se lee, el nombre coincide con el de la cuenta y la selfie es de la misma persona. Al aprobar escribe el número de carnet; se guarda solo su huella, nunca el número. (P)
- S6. Un carnet vale para una sola cuenta verificada a la vez. (P)
- S7. Al rechazar hay que escribir el motivo, de 1 a 500 caracteres. La persona lo ve en su perfil y puede mandar las fotos de nuevo, hasta 3 envíos cada 24 horas. (P)
- S8. Nadie revisa su propia verificación.
- S9. Si la persona cambia su nombre o apellido, pierde "Verificado" y puede pedirlo de nuevo; el formulario lo avisa antes de guardar. Un pedido en revisión se cancela. Vale también si el cambio se hace por fuera de la web. (P)
- S10. Remata puede quitar "Verificado" con un motivo. Una cuenta suspendida no lo muestra. (P)
- S11. "Verificado" aparece junto al nombre del vendedor en su tienda, en el detalle de la subasta y en los lives. Es distinto de "Buen vendedor", que sigue siendo automático. Al tocarlo o leerlo se entiende: "Remata comprobó su identidad". No dice nada sobre sus productos ni promete garantía.
- S12. Desde afuera solo se puede saber si una cuenta está verificada. Nunca el estado del pedido, el motivo, las fechas ni quién decidió.
- S13. No se manda SMS. La persona se entera en su perfil. (P)
- S14. La privacidad explica qué se pide, para qué, quién lo ve y cuándo se borra. Sigue oculta al público hasta la revisión de un abogado, pero la pantalla de envío dice lo esencial.

## Antes de publicar

- El borrado automático de fotos privadas tiene que estar configurado y comprobado en el sitio real (`docs/pagos-retencion.md`). Sin eso, S4 no se cumple y la pantalla mentiría.
- Permiso nuevo del usuario para base y web.

## Tareas

- [x] T1. Base: bucket privado `verificaciones`, tablas, funciones, borrado, cambio de nombre, suspensión y lectura pública. Migración `20270127100000_verificacion_identidad.sql` y prueba `66_verificacion_identidad.test.sql`.
- [x] T2. Web de la persona: tarjeta en el perfil, `/perfil/verificacion`, aviso al cambiar el nombre y limpieza del bucket nuevo.
- [x] T3. Web de Remata: `/admin/verificaciones` con pendientes, fotos, aprobar, rechazar y quitar.
- [x] T4. Insignia "Verificado" en tienda, subasta y lives, y texto de privacidad.
- [ ] T5. Recorrido en Chrome a 320, 390 y 1280, pruebas completas y mostrárselo al usuario.
