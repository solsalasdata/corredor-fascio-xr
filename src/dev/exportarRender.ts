import * as THREE from 'three';
import { fotosListas } from '../three/util/fotos';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Herramienta interna (solo `npm run dev`): exporta la escena tal como se ve (sin hotspots ni efectos)
 * a GLB para renderizarla con trazado de rayos en Blender (`scripts/render/`).
 * Devuelve el GLB en base64 por partes en `window.__escenaRender`.
 */
export async function exportarEscenaRender(scene: THREE.Scene) {
  await fotosListas();
  const ocultos: THREE.Object3D[] = [];
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m || !o.visible) return;
    const ms = Array.isArray(m) ? m : [m];
    const invisible = ms.every((x) => !x.visible || (x.transparent && x.opacity < 0.05) || x.blending === THREE.AdditiveBlending);
    if (invisible || o.type === 'Sprite' || o.type === 'Points' || o.type === 'Line' || o.type === 'LineSegments') { o.visible = false; ocultos.push(o); }
  });
  try {
    const glb = (await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 })) as ArrayBuffer;
    const u8 = new Uint8Array(glb);
    const partes: string[] = [];
    const paso = 4 * 1024 * 1024;
    for (let i = 0; i < u8.length; i += paso) {
      let s = '';
      const sub = u8.subarray(i, i + paso);
      for (let k = 0; k < sub.length; k += 0x8000) s += String.fromCharCode(...sub.subarray(k, k + 0x8000));
      partes.push(btoa(s));
    }
    return partes;
  } finally {
    for (const o of ocultos) o.visible = true;
  }
}
