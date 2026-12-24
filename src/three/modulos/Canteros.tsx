import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { T } from '../../config/trazado';
import { aleatorio } from '../util/geometria';
import { materiales, registrarExtra } from '../util/materiales';
import { Caja } from '../escena/Elementos';
import { mergeSimple } from '../escena/Calle';

/** Tramos (en X) con cantero separador entre el carril exclusivo y los carriles generales, junto a las dársenas y fuera de los cruces. */
export const CANTEROS: [number, number][] = [[-96, -86], [-80, -67], [-62, -54], [-1, 14], [19, 27], [36, 46], [58, 72]];

/** Cantero de hormigón facetado tipo Metrobús de Av. Corrientes (pedido de la arquitecta, 14-dic-2026). */
const MB = { ancho: 0.95, alto: 0.55, tramo: 1.8, saliente: 0.17 };

/** Caras laterales facetadas: cada tramo es una "punta de diamante" que sale hacia afuera a distinta altura. */
function geoFacetada(largo: number, semilla: number) {
  const r = aleatorio(semilla * 13 + 5);
  const pos: number[] = [], uv: number[] = [];
  const tri = (...v: number[][]) => { for (const p of v) { pos.push(p[0], p[1], p[2]); uv.push(p[0] * 0.8 + p[2] * 0.8, p[1] * 0.8); } };
  const n = Math.max(1, Math.round(largo / MB.tramo)), paso = largo / n, H = MB.alto, W = MB.ancho / 2;
  for (const lado of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const x0 = -largo / 2 + i * paso, x1 = x0 + paso;
      const xp = x0 + paso * (0.3 + r() * 0.4), yp = H * (i % 2 ? 0.62 : 0.32) + (r() - 0.5) * 0.06;
      const zb = lado * W, zp = lado * (W + MB.saliente * (0.7 + r() * 0.5));
      const BL = [x0, 0, zb], BR = [x1, 0, zb], TL = [x0, H, zb], TR = [x1, H, zb], P = [xp, yp, zp];
      // Orden de vértices según el lado para que las normales miren hacia afuera.
      if (lado > 0) tri(BL, BR, P, BR, TR, P, TR, TL, P, TL, BL, P);
      else tri(BR, BL, P, TR, BR, P, TL, TR, P, BL, TL, P);
    }
  }
  // Testeros en punta (chanfle) y tapa con borde.
  for (const k of [-1, 1]) {
    const x = k * largo / 2, xt = x + k * 0.35;
    const a = [x, 0, -W], b = [x, 0, W], c = [x, H, W], d = [x, H, -W], e = [xt, 0, 0], f = [xt, H, 0];
    if (k > 0) tri(a, e, f, a, f, d, e, b, c, e, c, f, d, f, c);
    else tri(e, a, f, f, a, d, b, e, c, c, e, f, f, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const matsPlantas: Record<string, THREE.MeshStandardMaterial> = {};
/** Materiales lisos para las plantas del cantero (morado de tradescantia, verdes de arbustos, tierra oscura). */
function materialPlanta(color: string, dobleCara = false) {
  if (!matsPlantas[color]) {
    matsPlantas[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: dobleCara ? THREE.DoubleSide : THREE.FrontSide });
    registrarExtra('propuesta', matsPlantas[color]);
  }
  return matsPlantas[color];
}

function CanteroMetrobus({ x0, x1, semilla }: { x0: number; x1: number; semilla: number }) {
  const m = materiales('propuesta');
  const largo = x1 - x0, xc = (x0 + x1) / 2;
  const caras = useMemo(() => geoFacetada(largo, semilla), [largo, semilla]);
  const [matas, moradas] = useMemo(() => {
    const r = aleatorio(semilla * 31 + 11);
    const verdes: THREE.BufferGeometry[] = [], violetas: THREE.BufferGeometry[] = [];
    // Arbustos bajos (tipo pitosporo / lantana): matas de 40-70 cm hechas con ramilletes de hojas cruzados,
    // el mismo follaje calado de los árboles (no bolas macizas). Color por vértice: base en sombra, puntas con luz.
    const tarjeta = (cx: number, cy: number, cz: number, t: number) => {
      const g = new THREE.PlaneGeometry(t, t);
      g.translate(0, t * 0.3, 0);
      g.rotateX((r() - 0.5) * 0.9);
      g.rotateY(r() * Math.PI);
      g.translate(cx, cy, cz);
      const pos = g.attributes.position, nor = g.attributes.normal;
      const col = new Float32Array(pos.count * 3), tinte = 0.85 + r() * 0.3;
      for (let i = 0; i < pos.count; i++) {
        const dy = THREE.MathUtils.clamp((pos.getY(i) - MB.alto) / 0.7, 0, 1);
        const k = (0.45 + 0.6 * dy) * tinte;
        col.set([k, k * 1.02, k * 0.94], i * 3);
        // normales hacia arriba y afuera: luz de mata redondeada
        const nx = pos.getX(i) - cx, nz = pos.getZ(i) - cz;
        const l = Math.hypot(nx, 0.8, nz);
        nor.setXYZ(i, nx / l, 0.8 / l, nz / l);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      verdes.push(g);
    };
    for (let x = -largo / 2 + 0.3; x < largo / 2 - 0.3; x += 0.22 + r() * 0.16) {
      const z = (r() - 0.5) * 0.35, alto = 0.55 + r() * 0.3;
      for (let k = 0; k < 7; k++) tarjeta(x + (r() - 0.5) * 0.25, MB.alto - 0.08 + r() * 0.1, z + (r() - 0.5) * 0.25, alto * (0.8 + r() * 0.45));
    }
    // Tradescantia morada en los bordes, cayendo sobre el hormigón.
    for (let x = -largo / 2 + 0.2; x < largo / 2 - 0.2; x += 0.25 + r() * 0.35) {
      if (r() < 0.15) continue;
      const lado = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < 11; i++) {
        const g = new THREE.PlaneGeometry(0.09, 0.3);
        g.translate(0, 0.17, 0);
        g.rotateX(lado * (0.5 + r() * 0.9));
        g.rotateY((r() - 0.5) * 1.2);
        g.translate(x + (r() - 0.5) * 0.25, MB.alto - 0.02, lado * (MB.ancho / 2 - 0.12) + (r() - 0.5) * 0.1);
        violetas.push(g);
      }
    }
    return [mergeGeometries(verdes)!, mergeSimple(violetas)];
  }, [largo, semilla]);
  return (
    <group position={[xc, 0, -T.anchoCarril + 0.25]}>
      <mesh geometry={caras} material={m.hormigon} castShadow receiveShadow />
      <Caja p={[0, MB.alto - 0.03, 0]} s={[largo, 0.04, MB.ancho]} m={materialPlanta('#3b2f26')} sombra={false} />
      <mesh geometry={matas} material={m.follaje} castShadow />
      <mesh geometry={moradas} material={materialPlanta('#6a2f7e', true)} castShadow />
      <Caja p={[0, 0.008, MB.ancho / 2 + 0.25]} s={[largo + 0.7, 0.01, 0.12]} m={m.pinturaAmarilla} esc={1.5} sombra={false} />
    </group>
  );
}

export function Canteros() {
  return (
    <group name="canteros">
      {CANTEROS.map(([a, b], i) => <CanteroMetrobus key={a} x0={a} x1={b} semilla={i + 1} />)}
    </group>
  );
}
