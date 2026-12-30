import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEscena } from '../../store/useEscena';
import { aleatorio } from '../util/geometria';
import { segunMomento } from '../util/momento';
import { esMovil } from '../util/dispositivo';
import { lienzo, textura } from '../util/texturas';

/**
 * CIUDAD REAL alrededor del tramo: relieve, calles, ríos, edificios y arbolado de San Salvador de Jujuy.
 * Los archivos de `public/ciudad/` salen de datos abiertos (scripts/ciudad/, ver LICENCIAS.md): la planta de cada edificio
 * es la real; su altura es real solo cuando está cargada en el mapa y, si no, estimada. Las fachadas de fondo son genéricas.
 * Si los archivos no cargan, la avenida modelada a mano sigue funcionando sola.
 */

/** Celulares y lentes: menos edificios y árboles, y la imagen del suelo a media resolución. */
const LIVIANO = esMovil || (typeof navigator !== 'undefined' && /Quest|OculusBrowser|Pico/i.test(navigator.userAgent));
const RADIO = LIVIANO ? 950 : 2300;
const ARBOLES = LIVIANO ? 2500 : 14000;
const CARPETA = `${import.meta.env.BASE_URL}ciudad/`;

interface Datos { cerca: THREE.BufferGeometry; lejos: THREE.BufferGeometry; manzanas: Manzana[]; tanques: THREE.Matrix4[]; arboles: THREE.Matrix4[]; suelo: THREE.Texture; fondo: THREE.Texture; copas: THREE.Texture }
interface Manzana { muros: THREE.BufferGeometry; techos: THREE.BufferGeometry }

const bajar = async (archivo: string) => {
  const r = await fetch(CARPETA + archivo);
  if (!r.ok) throw new Error(`${archivo}: ${r.status}`);
  return r.arrayBuffer();
};

function grilla(n: number, lado: number, alto: (i: number) => number, omitir?: (x: number, z: number) => boolean) {
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx: number[] = [];
  const paso = (2 * lado) / (n - 1);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = -lado + i * paso, z = -lado + j * paso;
    pos.set([x, alto(k), z], k * 3);
    uv.set([i / (n - 1), 1 - j / (n - 1)], k * 2);
    if (i < n - 1 && j < n - 1 && !omitir?.(x + paso / 2, z + paso / 2)) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function leerRelieve(b: ArrayBuffer) {
  const [n, l, m, ll] = new Uint16Array(b, 0, 4);
  const cerca = new Int16Array(b, 8, n * n), lejos = new Int16Array(b, 8 + n * n * 2, m * m);
  const paso = (2 * l) / (n - 1);
  const g1 = grilla(n, l, (k) => {
    const x = -l + (k % n) * paso, z = -l + Math.floor(k / n) * paso;
    // debajo de la barranca y la avenida modeladas a mano el relieve queda escondido
    const bajo = Math.abs(x) < 245 && z < -12 && z > -44 ? 1.6 : Math.abs(x) < 262 && z >= -12 && z < 27 ? 0.12 : 0.05;
    return cerca[k] / 10 - bajo;
  });
  const g2 = grilla(m, ll, (k) => lejos[k] / 2, (x, z) => Math.abs(x) < l - 160 && Math.abs(z) < l - 160);
  return { cerca: g1, lejos: g2 };
}

/** Colores de frentes y techos de Jujuy: revoques claros, ocres y algunos fuertes; losas, membrana y chapa. */
const FRENTES = ['#c9c0b0', '#b8a992', '#d3ccbf', '#a9a195', '#bfa384', '#a08168', '#cfc3aa', '#b0b3b0', '#a27765', '#bfae82', '#98a3a7', '#d8d3c8', '#c4b8a4', '#ada598'];
const TECHOS = ['#7d7970', '#928e86', '#6c6963', '#a5a4a0', '#83878a', '#7c5244', '#68727a', '#8b8272'];

const TRAMO = 760; // m: lado de cada sector (lo que queda detrás de la cámara no se dibuja)

function leerEdificios(b: ArrayBuffer) {
  const v = new DataView(b), total = v.getUint32(0, true);
  const sectores = new Map<string, { mp: number[]; mn: number[]; mu: number[]; mc: number[]; tp: number[]; tu: number[]; tc: number[]; ti: number[] }>();
  const tanques: THREE.Matrix4[] = [];
  const frentes = FRENTES.map((c) => new THREE.Color(c)), techos = TECHOS.map((c) => new THREE.Color(c));
  const o = new THREE.Object3D(), r = aleatorio(5);
  let p = 4;
  for (let e = 0; e < total; e++) {
    const base = v.getInt16(p, true) / 10, alto = v.getUint8(p + 2) / 4, semilla = v.getUint8(p + 3), n = v.getUint8(p + 4);
    p += 6;
    const pts: THREE.Vector2[] = [];
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++, p += 4) {
      const q = new THREE.Vector2(v.getInt16(p, true) / 10, v.getInt16(p + 2, true) / 10);
      pts.push(q); cx += q.x / n; cz += q.y / n;
    }
    const d = Math.hypot(cx, cz);
    if (d > RADIO) break; // vienen ordenados por distancia
    const clave = `${Math.round(cx / TRAMO)},${Math.round(cz / TRAMO)}`;
    let s = sectores.get(clave);
    if (!s) sectores.set(clave, (s = { mp: [], mn: [], mu: [], mc: [], tp: [], tu: [], tc: [], ti: [] }));
    const cf = frentes[(semilla * 7 + n) % frentes.length], ct = techos[(semilla * 3 + n) % techos.length];
    const k = 0.86 + (semilla % 16) / 90;
    const y0 = base - 3, techo = base + alto, y1 = techo + (d < 700 ? 0.55 : 0);
    const corrido = semilla % 8;
    let largo = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i], c = pts[(i + 1) % n], w = a.distanceTo(c);
      if (w < 0.05) continue;
      const nx = (c.y - a.y) / w, nz = -(c.x - a.x) / w;
      // paredes de menos de 3 m quedan ciegas (la columna 0 de la textura no tiene ventanas)
      const u0 = w < 3 ? 0.02 : (Math.floor(largo / 3) + corrido) / 8, u1 = w < 3 ? 0.05 : u0 + Math.max(1, Math.round(w / 3)) / 8;
      // tres franjas: cimiento ciego (el terreno tiene pendiente), pisos enteros con ventanas y pretil ciego
      const pisos = Math.max(1, Math.round(alto / 3.1)) / 4;
      const franjas: [number, number, number, number, number, number][] = [[y0, base, 0.02, 0.05, 0.02, 0.1], [base, techo, u0, u1, 0, pisos]];
      if (y1 > techo) franjas.push([techo, y1, 0.02, 0.05, 0.05, 0.1]);
      for (const [ya, yb, ua, ub, va, vb] of franjas) for (const [q, arriba, u] of [[a, 0, ua], [a, 1, ua], [c, 1, ub], [a, 0, ua], [c, 1, ub], [c, 0, ub]] as const) {
        s.mp.push(q.x, arriba ? yb : ya, q.y); s.mn.push(nx, 0, nz); s.mu.push(u, arriba ? vb : va);
        const luz = ya === y0 ? 0.6 * k : ya === base && !arriba ? 0.66 * k : 1.04 * k; // el pie del muro se oscurece: apoya el edificio en el piso
        s.mc.push(cf.r * luz, cf.g * luz, cf.b * luz);
      }
      largo += w;
    }
    const i0 = s.tp.length / 3;
    for (const q of pts) { s.tp.push(q.x, techo, q.y); s.tu.push(q.x / 6, q.y / 6); s.tc.push(ct.r * k, ct.g * k, ct.b * k); }
    for (const [a, c, f] of THREE.ShapeUtils.triangulateShape(pts, [])) s.ti.push(i0 + a, i0 + f, i0 + c);
    if (d < 650 && alto > 2.8 && r() < 0.6) {
      const giro = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      o.position.set(cx + (r() - 0.5) * 2, techo + 0.95, cz + (r() - 0.5) * 2); o.rotation.set(0, -giro, 0); o.scale.setScalar(0.85 + r() * 0.4); o.updateMatrix();
      tanques.push(o.matrix.clone());
    }
  }
  const manzanas = [...sectores.values()].map((s) => {
    const muros = new THREE.BufferGeometry(), techosG = new THREE.BufferGeometry();
    muros.setAttribute('position', new THREE.Float32BufferAttribute(s.mp, 3));
    muros.setAttribute('normal', new THREE.Float32BufferAttribute(s.mn, 3));
    muros.setAttribute('uv', new THREE.Float32BufferAttribute(s.mu, 2));
    muros.setAttribute('color', new THREE.Float32BufferAttribute(s.mc, 3));
    techosG.setAttribute('position', new THREE.Float32BufferAttribute(s.tp, 3));
    techosG.setAttribute('normal', new THREE.Float32BufferAttribute(s.tp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    techosG.setAttribute('uv', new THREE.Float32BufferAttribute(s.tu, 2));
    techosG.setAttribute('color', new THREE.Float32BufferAttribute(s.tc, 3));
    techosG.setIndex(s.ti);
    return { muros, techos: techosG };
  });
  return { manzanas, tanques };
}

function leerArboles(b: ArrayBuffer) {
  const a = new Int16Array(b), r = aleatorio(9), o = new THREE.Object3D();
  return Array.from({ length: Math.min(ARBOLES, a.length / 4) }, (_, i) => {
    const s = a[i * 4 + 3] / 100;
    o.position.set(a[i * 4] / 10, a[i * 4 + 1] / 10 - 0.2, a[i * 4 + 2] / 10);
    o.rotation.set(0, r() * Math.PI, 0);
    o.scale.set(s * (0.9 + r() * 0.3), s, s * (0.9 + r() * 0.3));
    o.updateMatrix();
    return o.matrix.clone();
  });
}

/** Módulos de fachada genérica (8 × 4 pisos) y su versión encendida para la noche. El blanco se tiñe con el color de cada edificio. */
function texturasVentanas() {
  const W = 1024, H = 512, mw = W / 8, mh = H / 4, r = aleatorio(12);
  const huecos: { x: number; y: number; w: number; h: number; luz: boolean }[] = [];
  const mapa = lienzo(W, H, (ctx) => {
    ctx.fillStyle = '#f4f2ee'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { ctx.fillStyle = `rgba(90,80,70,${r() * 0.07})`; ctx.fillRect(r() * W, r() * H, 3 + r() * 22, 2 + r() * 9); }
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = 'rgba(70,64,58,0.28)'; ctx.fillRect(0, j * mh, W, 3);
      for (let i = 0; i < 8; i++) {
        if (i === 0) continue; // columna ciega (medianeras)
        const tipo = r(), balcon = tipo > 0.72;
        const w = mw * (0.36 + r() * 0.16), h = balcon ? mh * 0.68 : mh * (0.38 + r() * 0.1);
        const x = i * mw + (mw - w) / 2, y = j * mh + (balcon ? mh * 0.24 : mh * 0.27);
        ctx.fillStyle = 'rgba(40,36,32,0.35)'; ctx.fillRect(x - 5, y - 6, w + 10, 6); // sombra del dintel
        ctx.fillStyle = '#e9e6df'; ctx.fillRect(x - 5, y, w + 10, h + 6);
        const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#2b333a'); g.addColorStop(1, '#56636d');
        ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
        if (r() < 0.4) { ctx.fillStyle = r() < 0.5 ? '#c9c2b2' : '#8d7f6c'; ctx.fillRect(x, y, w, h * (0.3 + r() * 0.7)); }
        ctx.fillStyle = '#dcd8cf'; ctx.fillRect(x + w / 2 - 2, y, 4, h);
        if (balcon) { ctx.fillStyle = '#4a4845'; for (let k = 0; k <= 9; k++) ctx.fillRect(x - 12 + ((w + 24) * k) / 9, y + h * 0.55, 2, h * 0.45); ctx.fillRect(x - 12, y + h * 0.53, w + 24, 4); }
        huecos.push({ x, y, w, h, luz: r() < 0.42 });
      }
    }
  });
  const luces = lienzo(W, H, (ctx) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    for (const q of huecos) if (q.luz) { ctx.fillStyle = r() < 0.75 ? '#ffc98a' : '#dfe9ff'; ctx.fillRect(q.x, q.y, q.w, q.h); }
  });
  return { map: textura(mapa), emissiveMap: textura(luces) };
}

const texTecho = () => {
  const r = aleatorio(4);
  return textura(lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#efefef'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { const g = r() < 0.6 ? 90 : 255; ctx.fillStyle = `rgba(${g},${g - 6},${g - 14},${r() * 0.13})`; ctx.fillRect(r() * w, r() * h, 4 + r() * 50, 3 + r() * 26); }
    ctx.fillStyle = 'rgba(60,60,60,0.25)'; for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 64, w, 1.5);
  }));
};

/** Copa vista de lado sobre planos cruzados: de lejos se lee como un árbol y cuesta seis planos menos que uno modelado. */
function geoCopa() {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3, x = Math.cos(a) * 3.6, z = Math.sin(a) * 3.6, i = pos.length / 3, du = k === 1 ? 0.5 : 0;
    pos.push(-x, 0, -z, x, 0, z, x, 7.2, z, -x, 7.2, -z);
    nor.push(-x / 6, 0.7, -z / 6, x / 6, 0.7, z / 6, x / 6, 1, z / 6, -x / 6, 1, -z / 6);
    uv.push(du, 0, du + 0.5, 0, du + 0.5, 1, du, 1);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Las copas lejanas se afinaban hasta desaparecer (la transparencia se promedia al achicar): se compensa según la distancia. */
function materialCopas(map: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map, color: '#a3ad8c', alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.7 });
  m.onBeforeCompile = (s) => {
    // las normales son las de la copa entera: vistas del revés no se invierten (quedaban negras)
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 pasoTex = fwidth(vMapUv) * vec2(1024.0, 512.0);
      diffuseColor.a *= 1.0 + max(0.0, log2(max(pasoTex.x, pasoTex.y))) * 0.7;`);
  };
  return m;
}

async function cargar(): Promise<Datos> {
  const cargador = new THREE.TextureLoader().setPath(CARPETA);
  const imagen = async (f: string) => { const t = await cargador.loadAsync(f); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const [relieve, edificios, arboles, suelo, fondo, copas] = await Promise.all([
    bajar('relieve.bin'), bajar('edificios.bin'), bajar('arboles.bin'), imagen(LIVIANO ? 'suelo-2048.webp' : 'suelo.webp'), imagen('lejos.webp'), imagen('copas.webp'),
  ]);
  return { ...leerRelieve(relieve), ...leerEdificios(edificios), arboles: leerArboles(arboles), suelo, fondo, copas };
}
let pedido: Promise<Datos> | null = null;
/** Espera la ciudad (la usan los guiones que sacan capturas). */
export const ciudadLista = () => (pedido ??= cargar());

function Instancias({ geo, mat, mats }: { geo: THREE.BufferGeometry; mat: THREE.Material; mats: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    mats.forEach((m, i) => ref.current!.setMatrixAt(i, m));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [mats]);
  return <instancedMesh ref={ref} args={[geo, mat, mats.length]} />;
}

function Contenido({ d }: { d: Datos }) {
  const momento = useEscena((s) => s.momento);
  const m = useMemo(() => {
    const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...p });
    return {
      suelo: std({ map: d.suelo, color: '#b4b0aa' }), fondo: std({ map: d.fondo, color: '#c2c4b8', roughness: 1 }),
      muros: std({ ...texturasVentanas(), vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.85 }),
      techos: std({ map: texTecho(), vertexColors: true }),
      copas: materialCopas(d.copas),
      tanque: std({ color: '#6d7378', roughness: 0.6 }),
    };
  }, [d]);
  const geos = useMemo(() => ({ copa: geoCopa(), tanque: new THREE.CylinderGeometry(0.55, 0.6, 1.25, 10).translate(0, 0.3, 0) }), []);
  useEffect(() => { m.muros.emissiveIntensity = segunMomento(momento, 0, 0, 0.45, 0.9); }, [momento, m]);
  return (
    <group name="ciudad" userData={{ noExportarAR: true }}>
      <mesh geometry={d.cerca} material={m.suelo} receiveShadow />
      <mesh geometry={d.lejos} material={m.fondo} />
      {d.manzanas.map((q, i) => (
        <group key={i}>
          <mesh geometry={q.muros} material={m.muros} />
          <mesh geometry={q.techos} material={m.techos} />
        </group>
      ))}
      <Instancias geo={geos.tanque} mat={m.tanque} mats={d.tanques} />
      <Instancias geo={geos.copa} mat={m.copas} mats={d.arboles} />
    </group>
  );
}

export function Ciudad() {
  const [d, setD] = useState<Datos | null>(null);
  useEffect(() => {
    let vivo = true;
    ciudadLista().then((x) => vivo && setD(x)).catch((e) => { pedido = null; console.warn('Entorno de la ciudad no disponible', e); });
    return () => { vivo = false; };
  }, []);
  return d && <Contenido d={d} />;
}
