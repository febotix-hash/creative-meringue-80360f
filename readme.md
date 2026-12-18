# Hoja

Procesador de texto simple, sin distracciones. App web instalable (PWA) para Android.

## Cómo publicarla (gratis)

Una PWA necesita estar en una dirección https para poder instalarse. Dos opciones:

**Netlify (la más rápida)**
1. Entra a https://app.netlify.com/drop
2. Arrastra esta carpeta (o el .zip) a la página.
3. Netlify te da una dirección https. Ábrela en Chrome desde el teléfono.

**GitHub Pages**
1. Crea un repositorio y sube estos archivos a la raíz.
2. En Settings → Pages, elige la rama principal como origen.
3. Abre la dirección que te da GitHub en Chrome desde el teléfono.

## Cómo instalarla en el teléfono

En Chrome, abre la dirección y toca «Instalar app» en el menú de Hoja (pestaña Archivo),
o el menú ⋮ de Chrome → «Instalar app» / «Añadir a la pantalla de inicio».

## Cómo actualizarla

Cambia los archivos, sube el número de `CACHE` en `sw.js` (por ejemplo `hoja-v2`)
y vuelve a publicar. Los teléfonos toman la versión nueva la segunda vez que abren la app.

## Archivos

- `index.html`, `app.css`, `app.js`: la app.
- `sw.js`: la deja disponible sin internet.
- `manifest.webmanifest` e `icons/`: lo que Android usa para instalarla.

Los documentos y las fuentes se guardan en el propio teléfono (IndexedDB). No se envía nada a ningún servidor.
