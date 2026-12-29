# Ciudad de alrededor: fuentes y licencias

Archivos derivados, generados con `scripts/ciudad/` a partir de datos abiertos.

| Dato | Fuente | Licencia |
|---|---|---|
| Plantas de edificios, calles, agua y usos del suelo (`edificios.bin`, `suelo*.webp`) | [Overture Maps](https://docs.overturemaps.org/attribution/) 2026-12-16.0: © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), Google Open Buildings, Microsoft Building Footprints | ODbL 1.0 |
| Relieve (`relieve.bin`) | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen/Tilezen, con datos SRTM y otros) | Dominio público y [atribuciones propias](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| Color del suelo (`suelo*.webp`, `lejos.webp`) | Contiene datos modificados de Copernicus Sentinel (2025) | Uso libre con atribución |
| Árboles lejanos (`copas.webp`) | Generados desde los árboles del proyecto; hojas de Poly Haven | CC0 |

`edificios.bin` es una base derivada de datos ODbL: se puede reutilizar con esa misma licencia.

**Qué es real y qué es estimado.** La ubicación y la planta de los edificios, las calles, el río y el relieve son los del mapa,
con ajustes de pocos metros junto a la avenida para que coincidan con el tramo modelado a mano. La altura es real solo en los pocos edificios que la tienen cargada;
en el resto se estima. Los frentes de fondo, los colores y los árboles son genéricos.
