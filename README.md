# Marvel Vault

Guía de visionado del **Universo Cinematográfico de Marvel (restante)** y la **Saga X-Men**, con progreso guardado automáticamente en tu dispositivo. App estática: solo HTML, CSS y JavaScript. Sin build, sin dependencias, sin configuración.

## Qué hace

- **Dos cronologías independientes** (UCM y X-Men): completar una no afecta la otra.
- **"Tu siguiente contenido"**: tarjeta destacada con el próximo título pendiente y botón para marcarlo como visto. El siguiente aparece solo, sin recargar.
- **Tarjetas expandibles** con sinopsis, director, estudio, cronología, personajes y —en las series— la lista completa de episodios con checkbox individual.
- **Progreso en tiempo real**: anillo de porcentaje, barra segmentada tipo rollo de película, tiempo visto / restante y estadísticas globales.
- **Buscador + filtros** (Todo, Películas, Series, Pendientes, Completadas).
- **Deshacer**, **exportar/importar** el progreso como `.json`, insignias al completar una saga y atajos de teclado (`/` buscar, `1`/`2` cambiar de universo).

## Estructura

```
marvel-vault/
├── index.html
├── styles.css
├── data.js
├── app.js
└── README.md
```

## Probar en local

Abre `index.html` directamente en el navegador (doble clic). Funciona tal cual; el progreso se guarda en `localStorage`.

## Publicar en Vercel desde el teléfono

**Opción A — Arrastrar la carpeta (lo más rápido):**
1. Entra a **vercel.com** e inicia sesión.
2. Toca **Add New → Project → Deploy** y sube la carpeta `marvel-tracker` completa.
3. Vercel la detecta como sitio estático. Deja todo por defecto y pulsa **Deploy**.
4. En segundos tienes tu URL pública.

**Opción B — Con GitHub (para actualizar fácil después):**
1. Sube la carpeta a un repositorio nuevo en GitHub (desde la app de GitHub o la web).
2. En Vercel: **Add New → Project → Import** ese repositorio.
3. Framework Preset: **Other** (sitio estático). Deja Build Command y Output vacíos.
4. **Deploy**. Cada cambio que subas a GitHub se publica solo.

> El progreso vive en el navegador de cada dispositivo. Para pasarlo de un teléfono a otro, usa **Exportar progreso** y luego **Importar** el `.json` en el otro.

## Notas sobre los datos

- Duraciones de películas: coinciden con lo que muestra Disney+.
- Títulos de episodios: verificados.
- Duración por episodio: aproximada (Marvel no publica todas oficialmente).
- Portadas: diseñadas con degradados por título para que la app funcione 100% offline y sin enlaces rotos.
