import * as THREE from 'three';
import { esMovil } from './dispositivo';

/**
 * Texturas fotográficas (licencia CC0, ver `public/tex/LICENCIAS.md`).
 * Cada material nace con su textura de lienzo y pasa a la foto cuando termina de bajar: si una foto no carga
 * (sin conexión, archivo faltante), queda el dibujo y la escena sigue andando.
 * En celulares se usa la versión de 512 px. Los archivos los genera `scripts/texturas.mjs`.
 */
export interface OpcionesFoto {
  /** Repeticiones de la foto por cada unidad de UV del material (UV en metros ÷ lado real de la foto). */
  repite?: number | [number, number];
  /** Color que multiplica la foto. */
  tinte?: THREE.ColorRepresentation;
  /** Fuerza del relieve. */
  relieve?: number;
}

const cargador = new THREE.TextureLoader();
const pendientes: Promise<void>[] = [];
const cache = new Map<string, Promise<THREE.Texture>>();

function pedir(clave: string, tipo: 'color' | 'normal') {
  const archivo = `${import.meta.env.BASE_URL}tex/${clave}-${tipo}${esMovil ? '-512' : ''}.webp`;
  let p = cache.get(archivo);
  if (!p) {
    p = cargador.loadAsync(archivo);
    cache.set(archivo, p);
  }
  return p;
}

function preparar(base: THREE.Texture, color: boolean, { repite = 1 }: OpcionesFoto) {
  const t = base.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const [u, v] = Array.isArray(repite) ? repite : [repite, repite];
  t.repeat.set(u, v);
  t.needsUpdate = true;
  return t;
}

/** Cambia el dibujo de `material` por la foto `clave` apenas carga. Devuelve el mismo material. */
export function conFoto<M extends THREE.MeshStandardMaterial>(material: M, clave: string, opciones: OpcionesFoto = {}): M {
  pendientes.push(
    Promise.all([pedir(clave, 'color'), pedir(clave, 'normal')]).then(([color, normal]) => {
      material.map = preparar(color, true, opciones);
      material.normalMap = preparar(normal, false, opciones);
      material.normalScale.setScalar(opciones.relieve ?? 1);
      material.bumpMap = null;
      if (opciones.tinte !== undefined) material.color.set(opciones.tinte);
      material.needsUpdate = true;
    }).catch(() => console.warn(`Textura «${clave}» no disponible: queda la versión dibujada`)),
  );
  return material;
}

/** Igual que `conFoto`, para follaje con fondo transparente (solo color: las normales ya vienen de la forma de la copa). */
export function conFotoCalada<M extends THREE.MeshStandardMaterial>(material: M, clave: string, tinte: THREE.ColorRepresentation): M {
  pendientes.push(
    pedir(clave, 'color').then((color) => {
      const t = preparar(color, true, {});
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      material.map = t;
      material.color.set(tinte);
      material.needsUpdate = true;
    }).catch(() => console.warn(`Textura «${clave}» no disponible: queda la versión dibujada`)),
  );
  return material;
}

/** Espera a que terminen todas las fotos pedidas (lo usan los exportadores de AR y de render). */
export async function fotosListas() {
  for (let n = -1; n !== pendientes.length;) {
    n = pendientes.length;
    await Promise.all(pendientes);
  }
}
