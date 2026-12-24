import * as THREE from 'three';
import { Suspense, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useEscena, type Estado } from '../store/useEscena';
import { aplicarHorario } from '../three/util/materiales';
import { Calle } from '../three/escena/Calle';
import { Fachadas } from '../three/escena/Fachadas';
import { AscensorUrbano } from '../three/escena/AscensorUrbano';
import { EstadoActual } from '../three/estados/EstadoActual';
import { PropuestaRemodelada } from '../three/estados/PropuestaRemodelada';
import { fotosListas } from '../three/util/fotos';
import { arConfig } from './arConfig';

/**
 * Exportador de la maqueta para la AR en celular (herramienta interna, solo en `npm run dev`).
 * Monta la escena sin tránsito, hotspots ni efectos, la "hornea" en pocas mallas (una por material)
 * y la entrega como GLB en `window.__maquetaAR`. Lo usa `scripts/exportar-ar.mjs`.
 */

declare global {
  interface Window { __maquetaAR?: { listo: boolean; base64?: string; error?: string; resumen?: string } }
}

type Pieza = { geo: THREE.BufferGeometry; mat: THREE.Material };

const ATRIBUTOS = ['position', 'normal', 'uv'] as const;

/** Deja la geometría con position/normal/uv (lo que admiten Quick Look y Scene Viewer) y no indexada. */
function normalizar(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) if (!(ATRIBUTOS as readonly string[]).includes(k)) out.deleteAttribute(k);
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  out.morphAttributes = {};
  out.clearGroups();
  out = out.attributes.position ? out : new THREE.BufferGeometry();
  return out;
}

/** Matriz espejada: se invierte el orden de los vértices para que las caras sigan mirando hacia afuera. */
function invertirCaras(g: THREE.BufferGeometry) {
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const n = a.itemSize, arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < n; k++) { const t = arr[(i + 1) * n + k]; arr[(i + 1) * n + k] = arr[(i + 2) * n + k]; arr[(i + 2) * n + k] = t; }
    }
  }
}

function visibleEnCadena(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** Copia "limpia" del material: sin recortes del comparador ni banderas de pantalla. */
function materialExportable(m: THREE.Material, color?: THREE.Color): THREE.Material {
  const c = m.clone();
  c.clippingPlanes = null;
  c.side = THREE.DoubleSide === m.side ? THREE.DoubleSide : THREE.FrontSide;
  if (color && 'color' in c) (c as THREE.MeshStandardMaterial).color.multiply(color);
  return c;
}

const exportable = (m: THREE.Material | undefined): m is THREE.Material =>
  !!m && m.visible && !(m.transparent && m.opacity < 0.05) && !(m as THREE.MeshBasicMaterial).wireframe &&
  (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial || m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshPhongMaterial);

/**
 * Separa una malla multimaterial (p. ej. las fachadas: frente con textura propia y laterales de revoque)
 * en una geometría por grupo, para que cada cara conserve su material al hornear.
 */
function porMaterial(g: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]): { geo: THREE.BufferGeometry; mat: THREE.Material }[] {
  if (!Array.isArray(material)) return exportable(material) ? [{ geo: g, mat: material }] : [];
  if (!g.groups.length) return exportable(material[0]) ? [{ geo: g, mat: material[0] }] : [];
  // Sin índice, el vértice i corresponde a la posición i del índice: los rangos de grupo se aplican tal cual.
  const plano = g.index ? g.toNonIndexed() : g;
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  for (const grupo of g.groups) {
    const m = material[grupo.materialIndex ?? 0];
    if (!exportable(m)) continue;
    const fin = Math.min(grupo.start + grupo.count, plano.attributes.position.count);
    const sub = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(plano.attributes) as [string, THREE.BufferAttribute][]) {
      sub.setAttribute(k, new THREE.BufferAttribute(a.array.slice(grupo.start * a.itemSize, fin * a.itemSize), a.itemSize, a.normalized));
    }
    out.push({ geo: sub, mat: m });
  }
  return out;
}

type Vertice = { p: THREE.Vector3; n: THREE.Vector3; uv: THREE.Vector2 };
const interp = (a: Vertice, b: Vertice, t: number): Vertice => ({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), uv: a.uv.clone().lerp(b.uv, t) });

/**
 * Corta la geometría (no indexada, en coordenadas de mundo) contra el rectángulo de la maqueta en planta:
 * los tramos largos de calle y vereda quedan exactamente en el borde, como una maqueta física cortada.
 */
function recortar(g: THREE.BufferGeometry, r: typeof arConfig.recorte): THREE.BufferGeometry | null {
  const P = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal as THREE.BufferAttribute, U = g.attributes.uv as THREE.BufferAttribute;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  if (b.min.x >= r.x[0] && b.max.x <= r.x[1] && b.min.z >= r.z[0] && b.max.z <= r.z[1]) return g;
  const planos: [axis: 'x' | 'z', lim: number, signo: 1 | -1][] = [['x', r.x[0], 1], ['x', r.x[1], -1], ['z', r.z[0], 1], ['z', r.z[1], -1]];
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [];
  const v = (i: number): Vertice => ({ p: new THREE.Vector3().fromBufferAttribute(P, i), n: new THREE.Vector3().fromBufferAttribute(N, i), uv: new THREE.Vector2().fromBufferAttribute(U, i) });
  for (let i = 0; i < P.count; i += 3) {
    let poli = [v(i), v(i + 1), v(i + 2)];
    for (const [eje, lim, s] of planos) {
      const d = (q: Vertice) => s * (q.p[eje] - lim);
      const out: Vertice[] = [];
      for (let k = 0; k < poli.length; k++) {
        const a = poli[k], c = poli[(k + 1) % poli.length], da = d(a), dc = d(c);
        if (da >= 0) out.push(a);
        if ((da >= 0) !== (dc >= 0)) out.push(interp(a, c, da / (da - dc)));
      }
      poli = out;
      if (poli.length < 3) break;
    }
    for (let k = 1; k + 1 < poli.length; k++) {
      for (const q of [poli[0], poli[k], poli[k + 1]]) { pos.push(q.p.x, q.p.y, q.p.z); nor.push(q.n.x, q.n.y, q.n.z); uvs.push(q.uv.x, q.uv.y); }
    }
  }
  if (!pos.length) return null;
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return o;
}

function recolectar(raiz: THREE.Object3D, recorte: typeof arConfig.recorte): Pieza[] {
  raiz.updateMatrixWorld(true);
  const piezas: Pieza[] = [];
  const cacheMat = new Map<string, THREE.Material>();
  const mat = (m: THREE.Material, color?: THREE.Color) => {
    const k = m.uuid + (color ? color.getHexString() : '');
    let c = cacheMat.get(k);
    if (!c) { c = materialExportable(m, color); cacheMat.set(k, c); }
    return c;
  };
  const caja = new THREE.Box3();
  const tocaRecorte = (g: THREE.BufferGeometry, mw: THREE.Matrix4) => {
    if (!g.boundingBox) g.computeBoundingBox();
    caja.copy(g.boundingBox!).applyMatrix4(mw);
    return caja.max.x >= recorte.x[0] && caja.min.x <= recorte.x[1] && caja.max.z >= recorte.z[0] && caja.min.z <= recorte.z[1];
  };
  const agregar = (g: THREE.BufferGeometry, mw: THREE.Matrix4, m: THREE.Material) => {
    const base = normalizar(g).applyMatrix4(mw);
    if (mw.determinant() < 0) invertirCaras(base);
    const r = recortar(base, recorte);
    if (r) piezas.push({ geo: r, mat: m });
  };

  raiz.traverse((o) => {
    const malla = o as THREE.Mesh;
    if (!malla.isMesh || !visibleEnCadena(o)) return;
    // Textos troika (carteles, nombres de calles): su material es un shader propio que el GLB no admite.
    if ('text' in o || malla.userData.noExportarAR) return;
    const partes = porMaterial(malla.geometry, malla.material);
    if (!partes.length) return;
    const inst = o as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      const mi = new THREE.Matrix4(), mw = new THREE.Matrix4(), col = new THREE.Color();
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, mi);
        mw.multiplyMatrices(inst.matrixWorld, mi);
        if (!tocaRecorte(inst.geometry, mw)) continue;
        const c = inst.instanceColor ? (inst.getColorAt(i, col), col.clone()) : undefined;
        for (const p of partes) agregar(p.geo, mw, mat(p.mat, c));
      }
      return;
    }
    if (!tocaRecorte(malla.geometry, malla.matrixWorld)) return;
    for (const p of partes) agregar(p.geo, malla.matrixWorld, mat(p.mat));
  });
  return piezas;
}

/** Une todas las piezas que comparten material en una sola malla (pocas llamadas de dibujo en el celular). */
function hornear(piezas: Pieza[]): THREE.Group {
  const porMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const p of piezas) {
    if (!porMat.has(p.mat)) porMat.set(p.mat, []);
    porMat.get(p.mat)!.push(p.geo);
  }
  const g = new THREE.Group();
  for (const [m, geos] of porMat) {
    const unida = mergeGeometries(geos, false);
    if (!unida) continue;
    const malla = new THREE.Mesh(unida, m);
    malla.name = m.name || 'pieza';
    g.add(malla);
  }
  return g;
}

/**
 * Reduce las texturas de lienzo a `max` px de lado y las guarda en JPEG (salvo las que llevan transparencia):
 * el GLB viaja por datos móviles desde la parada.
 */
function achicarTexturas(g: THREE.Object3D, max: number) {
  const hechas = new Map<string, THREE.Texture>();
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m) return;
    // bumpMap no existe en glTF: se descarta.
    m.bumpMap = null;
    const conAlfa = m.transparent || m.alphaTest > 0 || !!m.alphaMap;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'] as const) {
      const t = m[k] as THREE.Texture | null;
      if (!t) continue;
      const img = t.image as HTMLCanvasElement | HTMLImageElement | undefined;
      if (!img || !('width' in img)) continue;
      const clave = t.uuid + (conAlfa && k === 'map' ? ':png' : ':jpg');
      let nueva = hechas.get(clave);
      if (!nueva) {
        const f = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * f);
        c.height = Math.round(img.height * f);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        nueva = t.clone();
        nueva.image = c;
        nueva.userData = { ...t.userData, mimeType: conAlfa && k === 'map' ? 'image/png' : 'image/jpeg' };
        nueva.needsUpdate = true;
        hechas.set(clave, nueva);
      }
      m[k] = nueva;
    }
  });
}

function Exportador({ estado }: { estado: Estado }) {
  const { scene, advance } = useThree();
  useEffect(() => {
    let cancelado = false;
    async function exportar() {
      try {
        await Promise.all([document.fonts.ready, fotosListas()]);
        if (cancelado) return;
        advance(0, false);
        advance(arConfig.instanteColectivo, false);
        const piezas = recolectar(scene, arConfig.recorte);
        const maqueta = hornear(piezas);
        achicarTexturas(maqueta, arConfig.texturaMaxPx);
        // Centro del recorte en el origen y piso (nivel vereda) en y = 0; escala de maqueta.
        const cx = (arConfig.recorte.x[0] + arConfig.recorte.x[1]) / 2, cz = (arConfig.recorte.z[0] + arConfig.recorte.z[1]) / 2;
        const raiz = new THREE.Group();
        raiz.name = `maqueta-fascio-${estado}`;
        const ajuste = new THREE.Group();
        ajuste.position.set(-cx, 0, -cz);
        ajuste.add(maqueta);
        raiz.add(ajuste);
        raiz.scale.setScalar(1 / arConfig.escala);
        const glb = (await new GLTFExporter().parseAsync(raiz, { binary: true, onlyVisible: true, maxTextureSize: arConfig.texturaMaxPx })) as ArrayBuffer;
        let s = '';
        const u8 = new Uint8Array(glb);
        for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
        const caja = new THREE.Box3().setFromObject(raiz);
        const tam = caja.getSize(new THREE.Vector3());
        if (cancelado) return;
        window.__maquetaAR = {
          listo: true,
          base64: btoa(s),
          resumen: `${estado}: ${piezas.length} piezas → ${maqueta.children.length} mallas · ${(glb.byteLength / 1e6).toFixed(2)} MB · ${tam.x.toFixed(2)} × ${tam.y.toFixed(2)} × ${tam.z.toFixed(2)} m`,
        };
      } catch (e) {
        if (!cancelado) window.__maquetaAR = { listo: true, error: String((e as Error)?.stack ?? e) };
      }
    }
    void exportar();
    return () => { cancelado = true; };
  }, [scene, advance, estado]);
  return null;
}

export default function ExportarAR() {
  const estado: Estado = new URLSearchParams(window.location.search).get('estado') === 'actual' ? 'actual' : 'propuesta';
  // vehiculos: true para que el colectivo detenido en la parada entre en la maqueta (el tránsito general, <Trafico>, no se monta).
  useEscena.setState({ estado, vehiculos: true, horario: 'dia' });
  aplicarHorario('dia');
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas frameloop="never" camera={{ position: [-18, 60, 80], fov: 50, far: 2000 }} gl={{ preserveDrawingBuffer: true }}>
        <ambientLight intensity={1.5} />
        <directionalLight position={[-30, 60, -40]} intensity={2} />
        <Suspense fallback={null}>
          <Calle />
          <Fachadas />
          <AscensorUrbano />
          {estado === 'actual' ? <EstadoActual /> : <PropuestaRemodelada />}
          <Exportador estado={estado} />
        </Suspense>
      </Canvas>
    </div>
  );
}
