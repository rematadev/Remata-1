# Fotos obligatorias al publicar una subasta

## Contexto

Hoy el formulario de `/publicar` no pide fotos y guarda `fotos: []`: la subasta sale "Sin foto". Solo la carga rápida de lives sube fotos (bucket público `fotos-productos`, 5 MB, JPG, PNG o WebP, hasta 60 por día).

## Spec

- S1. Para publicar una subasta hace falta al menos una foto. Hasta 6 por producto. La primera es la portada. Vale para el producto nuevo y para lo "Sin publicar".
- S2. La base lo exige, no solo el formulario: por fuera de la web tampoco se puede crear una subasta sin una foto propia, subida a `fotos-productos` y que exista. No se aceptan direcciones ajenas. Con la subasta publicada, por fuera de la web no se pueden vaciar las fotos ni poner ajenas.
- S3. Las fotos se sacan con la cámara o se eligen de la galería, se ven antes de publicar, se pueden quitar y se puede elegir otra como portada. Se achican en el celular antes de subirse, igual que en la carga rápida.
- S4. Si el producto ya tiene fotos (por ejemplo, de un live), aparecen cargadas; se pueden quitar y sumar otras.
- S5. Si algo falla, no se pierde lo escrito ni las fotos, y volver a tocar "Publicar" no crea dos productos ni vuelve a subir lo ya subido. Falta la foto: aviso claro junto a las fotos y el foco ahí.
- S6. En la subasta el comprador ve todas las fotos: una grande que se desliza con el dedo, con miniaturas o puntos para cambiar; también con teclado. Con una sola foto se ve como hoy.
- S6c. En el celular, las fotos van arriba de todo en la subasta, antes del título y del precio (pedido del usuario, 2026-12-29).
- S6b. Al girar el celular se sigue viendo la misma foto.
- S7. Las subastas ya publicadas sin foto siguen igual ("Sin foto"). La carga rápida de lives no cambia.
- S8. Producto y subasta nuevos se crean juntos o no se crea nada.

## Tasks

- [x] T1 · Base: `supabase/migrations/20270126100000_fotos_subasta.sql` y prueba `65_fotos_subasta.test.sql` (S1, S2, S5, S8)
- [x] T2 · Formulario de publicar con fotos (S1, S3, S4, S5)
- [x] T3 · Galería en la página de la subasta (S6, S7)
- [x] T4 · Pruebas completas y recorrido en Chrome a 320, 390 y 1280

## Log

- L1. 2026-12-29, sobre las fotos al publicar: "si es obligatorio subir fotos"
