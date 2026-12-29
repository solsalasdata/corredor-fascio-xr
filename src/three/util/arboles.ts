import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { aleatorio } from './geometria';
import { conFoto, conFotoCalada } from './fotos';
import { lienzo, textura } from './texturas';

/**
 * Árboles realistas: esqueleto de ramas ramificado + "tarjetas" de follaje con transparencia
 * (ramilletes de hojas pintados en canvas). La copa deja ver el cielo y las ramas, como el
 * arbolado urbano real de Av. Fascio (fresnos, ligustros y tipas jóvenes en cazuela), en lugar
 * de las bolas macizas típicas de un videojuego.
 */

export type TipoArbol = 'verde' | 'oscuro' | 'lapacho' | 'seco';

// ───────────────────────────── Texturas de follaje ─────────────────────────────

const PALETAS: Record<TipoArbol, { hojas: [number, number, number][]; flores?: [number, number, number][]; densidad: number }> = {
  // Verde de fresno/ligustro: hojas medianas, verde oliva con brillos amarillentos.
  verde: { hojas: [[52, 88, 30], [68, 104, 36], [40, 72, 26], [92, 122, 46], [58, 96, 32], [110, 132, 56]], densidad: 1.1 },
  // Arboleda de la barranca: verde más oscuro y frío.
  oscuro: { hojas: [[40, 72, 32], [54, 88, 38], [32, 60, 28], [70, 100, 46]], densidad: 1 },
  // Lapacho rosado en flor (casi sin hojas, ramilletes de flores).
  lapacho: { hojas: [[86, 104, 52]], flores: [[214, 104, 158], [226, 132, 176], [190, 84, 140], [236, 160, 196]], densidad: 0.9 },
  // Árbol seco / castigado del estado actual: pocas hojas amarillentas.
  seco: { hojas: [[120, 116, 64], [104, 98, 56], [138, 126, 72]], densidad: 0.45 },
};

const texCache = new Map<TipoArbol, THREE.CanvasTexture>();

/** Ramillete de hojas con fondo transparente (1024×1024): cientos de hojas finas, como el follaje de un render de arquitectura. */
export function texRamillete(tipo: TipoArbol) {
  const cached = texCache.get(tipo);
  if (cached) return cached;
  const pal = PALETAS[tipo];
  const r = aleatorio(tipo.length * 131 + 7);
  const c = lienzo(1024, 1024, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const ramitas: { x: number; y: number; a: number; l: number }[] = [];
    // ramitas que nacen del borde inferior y se abren en abanico
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.3;
      ramitas.push({ x: w / 2 + (r() - 0.5) * 120, y: h - 12, a, l: 420 + r() * 440 });
    }
    ctx.lineCap = 'round';
    for (const t of ramitas) {
      ctx.strokeStyle = 'rgba(70,56,42,1)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      const cx = t.x + Math.cos(t.a) * t.l * 0.5 + (r() - 0.5) * 40, cy = t.y + Math.sin(t.a) * t.l * 0.5;
      const ex = t.x + Math.cos(t.a) * t.l, ey = t.y + Math.sin(t.a) * t.l;
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    }
    const n = Math.round(1500 * pal.densidad);
    const hoja = (x: number, y: number, ang: number, largo: number, col: [number, number, number]) => {
      const k = 0.78 + r() * 0.42;
      const [cr, cg, cb] = col.map((v) => Math.min(255, Math.round(v * k)));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, -largo * 0.3, 0, largo * 0.3);
      g.addColorStop(0, `rgb(${Math.min(255, cr + 22)},${Math.min(255, cg + 24)},${Math.min(255, cb + 12)})`);
      g.addColorStop(1, `rgb(${cr},${cg},${cb})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, largo, largo * (0.32 + r() * 0.14), 0, 0, Math.PI * 2);
      ctx.fill();
      // nervadura central
      ctx.strokeStyle = `rgba(${Math.min(255, cr + 40)},${Math.min(255, cg + 40)},${Math.min(255, cb + 20)},0.45)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-largo * 0.85, 0);
      ctx.lineTo(largo * 0.85, 0);
      ctx.stroke();
      ctx.restore();
    };
    for (let i = 0; i < n; i++) {
      const t = ramitas[Math.floor(r() * ramitas.length)];
      const s = 0.25 + r() * 0.75;
      const x = t.x + Math.cos(t.a) * t.l * s + (r() - 0.5) * 150 * (0.4 + s);
      const y = t.y + Math.sin(t.a) * t.l * s + (r() - 0.5) * 150 * (0.4 + s);
      if (x < 16 || x > w - 16 || y < 16 || y > h - 16) continue;
      // hojas del fondo del ramillete más oscuras (sombra propia), las de afuera más claras
      const col = pal.hojas[Math.floor(r() * pal.hojas.length)];
      const luz = 0.62 + s * 0.5;
      hoja(x, y, t.a + (r() - 0.5) * 2.6, 15 + r() * 14, [col[0] * luz, col[1] * luz, col[2] * luz]);
    }
    if (pal.flores) {
      for (let i = 0; i < 1500; i++) {
        const t = ramitas[Math.floor(r() * ramitas.length)];
        const s = 0.35 + r() * 0.65;
        const x = t.x + Math.cos(t.a) * t.l * s + (r() - 0.5) * 160;
        const y = t.y + Math.sin(t.a) * t.l * s + (r() - 0.5) * 160;
        if (x < 16 || x > w - 16 || y < 16 || y > h - 16) continue;
        const col = pal.flores[Math.floor(r() * pal.flores.length)];
        ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 7 + r() * 7, 5 + r() * 5, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  const t = textura(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  texCache.set(tipo, t);
  return t;
}

/** Corteza: tronco gris pardo con fisuras verticales. */
let texCorteza: THREE.CanvasTexture | null = null;
export function texturaCorteza() {
  if (texCorteza) return texCorteza;
  const r = aleatorio(404);
  const c = lienzo(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5b4c3e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = r() * w;
      ctx.strokeStyle = r() < 0.5 ? 'rgba(30,24,18,0.5)' : 'rgba(140,128,112,0.25)';
      ctx.lineWidth = 1 + r() * 2.5;
      ctx.beginPath();
      ctx.moveTo(x, r() * h);
      ctx.lineTo(x + (r() - 0.5) * 6, r() * h);
      ctx.stroke();
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${110 + r() * 40},${110 + r() * 30},${90 + r() * 20},0.18)`;
      ctx.fillRect(r() * w, r() * h, 6 + r() * 20, 4 + r() * 16);
    }
  });
  texCorteza = textura(c);
  texCorteza.wrapS = texCorteza.wrapT = THREE.RepeatWrapping;
  return texCorteza;
}

/** Material de follaje con recorte alfa (proyecta sombras con la silueta de las hojas). */
export function materialFollaje(tipo: TipoArbol, extra: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: texRamillete(tipo), alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.8,
    vertexColors: true, // sombra interna de la copa (oclusión pintada por vértice)
    ...extra,
  });
  // Las normales de las hojas son las de la copa: del revés no hay que invertirlas (dejaba manchas grises).
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  // El lapacho conserva sus flores dibujadas: no hay foto libre de lapacho en flor.
  if (tipo === 'lapacho') return m;
  return conFotoCalada(m, tipo === 'seco' ? 'ramillete-seco' : 'ramillete-verde', tipo === 'oscuro' ? '#8fae84' : tipo === 'seco' ? '#ffffff' : '#a9c690');
}
export function materialCorteza(extra: THREE.MeshStandardMaterialParameters = {}) {
  return conFoto(new THREE.MeshStandardMaterial({ map: texturaCorteza(), color: '#d8d0c6', roughness: 0.96, ...extra }), 'corteza', { repite: [0.7, 0.5] });
}

// ───────────────────────────── Geometría ─────────────────────────────

export interface GeoArbol { tronco: THREE.BufferGeometry; hojas: THREE.BufferGeometry }
const geoCache = new Map<string, GeoArbol>();

const Y = new THREE.Vector3(0, 1, 0);

/**
 * Árbol procedural. `variante` cambia la forma; `lejano` reduce ramas y usa tarjetas más grandes
 * (arboleda de fondo instanciada). Medidas: ~6,5 m de alto, copa de ~5 m de diámetro.
 */
export function geoArbol(tipo: TipoArbol, variante: number, lejano = false): GeoArbol {
  const clave = `${tipo}|${variante % 4}|${lejano}`;
  const c = geoCache.get(clave);
  if (c) return c;
  const r = aleatorio(1000 + (variante % 4) * 37 + (tipo === 'seco' ? 500 : 0));
  const troncos: THREE.BufferGeometry[] = [];
  const hojas: THREE.BufferGeometry[] = [];
  const centroCopa = new THREE.Vector3(0, 4.4, 0);
  const radial = lejano ? 5 : 7;
  const nivelMax = lejano ? 2 : 3;
  const seco = tipo === 'seco';
  const cartasPorPunta = seco ? 2 : lejano ? 5 : 12;
  const tamCarta = lejano ? 2.1 : 0.9;
  const radioCopa = 2.7;

  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const tmp = new THREE.Vector3();

  const segmento = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const largo = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r1, r0, largo, radial, 1, true);
    // UV de corteza en metros
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * largo * 1.4);
    q.setFromUnitVectors(Y, tmp.subVectors(b, a).normalize());
    m.compose(tmp.addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    troncos.push(g);
  };

  const carta = (p: THREE.Vector3) => {
    const s = tamCarta * (0.75 + r() * 0.55);
    const g = new THREE.PlaneGeometry(s, s);
    g.translate(0, s * 0.42, 0); // la base de la carta nace en la ramita
    const e = new THREE.Euler(r() * Math.PI * 2, r() * Math.PI * 2, r() * Math.PI * 2);
    g.applyMatrix4(m.makeRotationFromEuler(e));
    g.translate(p.x, p.y, p.z);
    // Normales "esféricas" desde el centro de la copa: iluminación suave de volumen, sin facetas.
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nor = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(centroCopa);
      tmp.y *= 1.4;
      tmp.normalize();
      nor.setXYZ(i, tmp.x, tmp.y, tmp.z);
    }
    // Oclusión de la copa: hojas del interior y de abajo más oscuras, las de arriba y afuera con luz.
    // Es lo que da la «profundidad» de los árboles de render (sombras internas y huecos de luz).
    const col = new Float32Array(pos.count * 3);
    const tinte = 0.92 + r() * 0.16, calido = r() * 0.06;
    for (let i = 0; i < pos.count; i++) {
      tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(centroCopa);
      const afuera = Math.min(1, tmp.length() / radioCopa);
      const arriba = THREE.MathUtils.clamp(tmp.y / radioCopa, -1, 1);
      const k = THREE.MathUtils.clamp((0.34 + 0.62 * afuera * afuera + 0.2 * arriba) * tinte, 0.3, 1.1);
      col[i * 3] = k * (1 + calido);
      col[i * 3 + 1] = k;
      col[i * 3 + 2] = k * (1 - calido);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    hojas.push(g);
  };

  const rama = (origen: THREE.Vector3, dir: THREE.Vector3, largo: number, radio: number, nivel: number) => {
    // rama levemente curvada en 2 tramos
    const medio = origen.clone().addScaledVector(dir, largo * 0.5);
    const desvio = new THREE.Vector3(r() - 0.5, (r() - 0.3) * 0.5, r() - 0.5).multiplyScalar(largo * 0.12);
    medio.add(desvio);
    const fin = medio.clone().addScaledVector(dir, largo * 0.5);
    const rMedio = radio * 0.82, rFin = radio * 0.62;
    segmento(origen, medio, radio, rMedio);
    segmento(medio, fin, rMedio, rFin);
    if (nivel >= nivelMax) {
      for (let k = 0; k < cartasPorPunta; k++) {
        carta(fin.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.35, r() - 0.5).multiplyScalar(1.1)));
      }
      if (!lejano && !seco) carta(medio.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5).multiplyScalar(0.5)));
      return;
    }
    const hijos = nivel === 0 ? 3 + Math.floor(r() * 2) : 2 + Math.floor(r() * 2);
    const az0 = r() * Math.PI * 2;
    for (let i = 0; i < hijos; i++) {
      const az = az0 + (i / hijos) * Math.PI * 2 + (r() - 0.5) * 0.8;
      const apertura = (nivel === 0 ? 0.55 : 0.5) + r() * 0.35;
      const nd = dir.clone().multiplyScalar(Math.cos(apertura))
        .add(new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).multiplyScalar(Math.sin(apertura)));
      nd.y += 0.18; // fototropismo
      nd.normalize();
      const desde = i === 0 && nivel > 0 ? medio : fin;
      rama(desde, nd, largo * (0.68 + r() * 0.18), (desde === medio ? rMedio : rFin) * 0.72, nivel + 1);
    }
  };

  // Fuste: 2,2–2,8 m, levemente inclinado; luego la ramificación principal.
  const alto = 2.2 + r() * 0.6;
  const base = new THREE.Vector3(0, 0, 0);
  const cruz = new THREE.Vector3((r() - 0.5) * 0.25, alto, (r() - 0.5) * 0.25);
  segmento(base, new THREE.Vector3(cruz.x * 0.4, alto * 0.5, cruz.z * 0.4), 0.2, 0.16);
  segmento(new THREE.Vector3(cruz.x * 0.4, alto * 0.5, cruz.z * 0.4), cruz, 0.16, 0.13);
  // ensanche del cuello de raíz
  segmento(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, 0.35, 0), 0.3, 0.2);
  rama(cruz, new THREE.Vector3((r() - 0.5) * 0.2, 1, (r() - 0.5) * 0.2).normalize(), 1.8 + r() * 0.4, 0.13, 0);
  // relleno interior de la copa (evita huecos de "esqueleto pelado" en árboles sanos)
  if (!seco) {
    // grupos de follaje alrededor de la copa (forma irregular, con entrantes y salientes)
    const grupos = lejano ? 4 : 7, porGrupo = lejano ? 3 : 6;
    for (let gI = 0; gI < grupos; gI++) {
      const a = r() * Math.PI * 2, d = 0.9 + r() * 1.3;
      const c0 = new THREE.Vector3(Math.cos(a) * d, 3.7 + r() * 2.2, Math.sin(a) * d);
      for (let i = 0; i < porGrupo; i++) carta(c0.clone().add(new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).multiplyScalar(1.2)));
    }
  }

  const res: GeoArbol = { tronco: mergeGeometries(troncos)!, hojas: mergeGeometries(hojas)! };
  troncos.forEach((g) => g.dispose());
  hojas.forEach((g) => g.dispose());
  res.tronco.computeBoundingSphere();
  res.hojas.computeBoundingSphere();
  geoCache.set(clave, res);
  return res;
}
