import * as THREE from 'three';
import { forwardRef, useMemo } from 'react';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lienzo, textura } from '../util/texturas';
import { useEscena } from '../../store/useEscena';
import { escucharHorario, registrarExtra, useGrupo, useMat, type Grupo } from '../util/materiales';
import { calcoExtremo, calcoLado, crearCuerpo, evalCurva, geoCuerpo, pisoConArcos, planta, type Control, type Cuerpo, type Curva, type PuntoAnillo } from '../util/loft';
import { Caja, useCartel } from './Elementos';

/**
 * Vehículos del tránsito de Jujuy, modelados a partir de fotos de referencia: hatchback, sedán,
 * pickup doble cabina, taxi amarillo con número y colectivos urbanos con carrocería argentina
 * (parabrisas partido, cartel de línea, ventanillas con burletes). Sin marcas ni logos.
 *
 * Técnica: carrocería continua "lofteada" (ver util/loft.ts): una sección con piso, costado abombado,
 * hombro, invernadero y techo con bombé recorre el vehículo siguiendo curvas de perfil tomadas de
 * medidas reales. Vidrios, ópticas, parrillas, patentes y juntas de puertas se proyectan sobre esa
 * superficie, así acompañan la curvatura en lugar de ser cajas pegadas.
 */

type V3 = [number, number, number];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ───────────────────────────── Materiales compartidos ─────────────────────────────

const cacheMats = new Map<string, THREE.Material>();
/** Material compartido por grupo (registrado para que el comparador lo pueda recortar). */
function matGrupo<T extends THREE.Material>(grupo: Grupo, clave: string, crear: () => T): T {
  const k = grupo + '|' + clave;
  let m = cacheMats.get(k) as T | undefined;
  if (!m) { m = crear(); cacheMats.set(k, m); registrarExtra(grupo, m); }
  return m;
}

/** Pintura de auto: metalizada (gris, plata, azul…) o sólida (blanco, amarillo taxi), siempre con barniz. */
function pinturaAuto(color: string) {
  const c = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const solida = hsl.l > 0.85 || (hsl.s > 0.6 && hsl.l > 0.45);
  return new THREE.MeshPhysicalMaterial({
    color, metalness: solida ? 0.0 : 0.35, roughness: solida ? 0.32 : 0.38,
    clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1,
  });
}

// Ópticas: su brillo acompaña al horario (casi apagadas de día, encendidas de noche)
const opticas = new Set<THREE.MeshStandardMaterial>();
const stops = new Set<THREE.MeshStandardMaterial>();
let brilloFaro = 0.06, brilloStop = 0.15;
escucharHorario((h) => {
  const v = (dia: number, dorada: number, tarde: number, noche: number) => (h === 'noche' ? noche : h === 'tarde' ? tarde : h === 'dorada' ? dorada : dia);
  brilloFaro = v(0.06, 0.6, 2.5, 5);
  brilloStop = v(0.15, 0.6, 1.8, 3.2);
  opticas.forEach((m) => { m.emissiveIntensity = brilloFaro; });
  stops.forEach((m) => { m.emissiveIntensity = brilloStop; });
});

// ───────────────────────────── Texturas ─────────────────────────────

const cacheTex = new Map<string, THREE.Texture>();
function tex(clave: string, crear: () => THREE.Texture) {
  let t = cacheTex.get(clave);
  if (!t) { t = crear(); cacheTex.set(clave, t); }
  return t;
}
const clampTex = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };

/** Patente Mercosur genérica: fondo blanco, franja azul y caracteres negros. */
const patente = () => tex('patente', () => textura(lienzo(256, 84, (ctx, w, h) => {
  ctx.fillStyle = '#f4f4f0'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1d3f9a'; ctx.fillRect(0, 0, w, 20);
  ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#111'; ctx.font = 'bold 46px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('AB 123 CD', w / 2, 54);
})));

/** Sombra de contacto difusa bajo el vehículo (asienta el auto en el piso). */
const sombraContacto = () => tex('sombra', () => textura(lienzo(128, 128, (ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.8)'); g.addColorStop(0.55, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}), false));

const calcoTaxi = () => tex('taxi', () => clampTex(textura(lienzo(256, 104, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#111'; ctx.font = 'bold 74px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('0412', w / 2, h / 2 + 4);
}))));

/** Faro delantero: carcasa cromada en cuña, dos proyectores y tira LED diurna. Alfa = forma. */
const texFaro = () => tex('faro', () => clampTex(textura(lienzo(256, 96, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath(); ctx.moveTo(6, 14); ctx.lineTo(250, 34); ctx.quadraticCurveTo(254, 70, 236, 90); ctx.lineTo(30, 90); ctx.quadraticCurveTo(4, 88, 6, 14); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#e9edf0'); g.addColorStop(0.5, '#8a929a'); g.addColorStop(1, '#3a4046');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#15181b'; ctx.stroke();
  for (const [x, y, r] of [[78, 58, 22], [150, 62, 19]]) {
    const rg = ctx.createRadialGradient(x - 4, y - 5, 2, x, y, r);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.35, '#c9d0d6'); rg.addColorStop(0.8, '#4b535b'); rg.addColorStop(1, '#1a1e22');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#f3f6f8'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(20, 24); ctx.lineTo(236, 42); ctx.stroke();
  ctx.fillStyle = '#d98a1a'; ctx.fillRect(196, 66, 36, 14); // giro ámbar
}))));
const texFaroLuz = () => tex('faroLuz', () => clampTex(textura(lienzo(256, 96, (ctx, w, h) => {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  for (const [x, y, r] of [[78, 58, 16], [150, 62, 14]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(20, 24); ctx.lineTo(236, 42); ctx.stroke();
}))));

/** Óptica trasera: acrílico rojo con barras internas y reversa blanca. */
const texStop = () => tex('stop', () => clampTex(textura(lienzo(256, 96, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath(); ctx.moveTo(4, 10); ctx.lineTo(252, 6); ctx.lineTo(244, 88); ctx.quadraticCurveTo(120, 92, 10, 70); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#a2151a'); g.addColorStop(0.5, '#6d0b10'); g.addColorStop(1, '#3d0508');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#1a0a0b'; ctx.stroke();
  ctx.fillStyle = '#e04545'; for (let i = 0; i < 3; i++) ctx.fillRect(16, 22 + i * 16, 168, 7);
  ctx.fillStyle = '#d9dcdf'; ctx.fillRect(194, 22, 44, 40);
}))));
const texStopLuz = () => tex('stopLuz', () => clampTex(textura(lienzo(256, 96, (ctx, w, h) => {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff'; for (let i = 0; i < 3; i++) ctx.fillRect(16, 22 + i * 16, 168, 7);
}))));

/** Parrilla de plástico negro con alvéolos. */
const texParrilla = () => tex('parrilla', () => {
  const t = textura(lienzo(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#121315'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2b2e32';
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) ctx.fillRect(x + 1, y + 1, 5, 5);
    ctx.fillStyle = '#050505';
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) ctx.fillRect(x + 2, y + 3, 3, 3);
  }));
  t.repeat.set(4, 1);
  return t;
});

// ───────────────────────────── Autos: modelos ─────────────────────────────

type Tipo = 'sedan' | 'hatch' | 'pickup' | 'taxi';
type Base = Exclude<Tipo, 'taxi'>;

interface ModeloAuto {
  xr: number; xf: number; ancho: number;
  techo: Curva; cintura: Curva; piso: Curva;
  ruedas: { x: number[]; r: number; ancho: number };
  /** Invernadero (de la base de la luneta a la base del parabrisas) y techo pintado. */
  inv: [number, number]; techoPint: [number, number];
  /** Parantes del vidrio lateral (x0, x1). */
  parantes: [number, number][];
  /** Tramo del invernadero lateral pintado del color de la carrocería (parante C). */
  cPint?: [number, number];
  /** Exponente de la planta en el frente (más alto = trompa más cuadrada). */
  nF?: number;
  /** Ídem en la cola. */
  nR?: number;
  juntas: number[];
  faro: { y0: number; y1: number; z0: number; z1: number };
  stop: { y0: number; y1: number; z0: number; z1: number };
  parrilla: { y0: number; y1: number; z: number };
  toma: { y0: number; y1: number; z: number };
  patF: number; patR: number;
  caja?: [number, number];
  /** Luneta vertical pegada al portón (hatch): [medio ancho, y0, y1]. */
  lunetaPorton?: [number, number, number];
  radioF: number; radioR: number;
}

const MODELOS: Record<Base, ModeloAuto> = {
  // Sedán mediano (≈4,5 m): trompa baja, baúl escalonado
  sedan: {
    xr: -2.25, xf: 2.25, ancho: 1.78, radioF: 0.55, radioR: 0.45,
    techo: [[-2.25, 0.66], [-2.2, 0.9], [-2.05, 1.0], [-1.7, 1.05], [-1.2, 1.07], [-0.75, 1.38], [-0.4, 1.45], [0.3, 1.46], [0.62, 1.39], [1.25, 1.0], [1.85, 0.9], [2.15, 0.82], [2.25, 0.64]],
    cintura: [[-2.25, 0.62], [-2.15, 0.94], [-1.4, 1.0], [2.0, 0.93], [2.25, 0.6]],
    piso: [[-2.25, 0.44], [-2.1, 0.27], [-1.9, 0.22], [1.9, 0.22], [2.12, 0.26], [2.25, 0.4]],
    ruedas: { x: [1.36, -1.32], r: 0.31, ancho: 0.21 },
    inv: [-1.22, 1.27], techoPint: [-0.72, 0.6],
    parantes: [[-0.06, 0.05]], cPint: [-1.3, -0.95], juntas: [1.22, -0.02, -1.02],
    faro: { y0: 0.7, y1: 0.84, z0: 0.48, z1: 0.84 }, stop: { y0: 0.78, y1: 0.95, z0: 0.5, z1: 0.86 },
    parrilla: { y0: 0.66, y1: 0.76, z: 0.42 }, toma: { y0: 0.3, y1: 0.48, z: 0.58 }, patF: 0.52, patR: 0.7,
  },
  // Hatchback compacto (≈3,9 m)
  hatch: {
    xr: -1.95, xf: 1.95, ancho: 1.68, radioF: 0.5, radioR: 0.22, nR: 4,
    techo: [[-1.95, 0.6], [-1.97, 0.96], [-1.88, 1.12], [-1.72, 1.38], [-1.45, 1.45], [0.2, 1.47], [0.5, 1.38], [1.0, 1.02], [1.6, 0.92], [1.88, 0.8], [1.95, 0.62]],
    cintura: [[-1.95, 0.6], [-1.9, 1.02], [-1.5, 1.04], [1.7, 0.94], [1.95, 0.6]],
    piso: [[-1.95, 0.45], [-1.82, 0.26], [-1.6, 0.22], [1.6, 0.22], [1.82, 0.26], [1.95, 0.4]],
    ruedas: { x: [1.22, -1.24], r: 0.295, ancho: 0.2 },
    inv: [-1.75, 1.02], techoPint: [-1.8, 0.43], lunetaPorton: [0.44, 1.06, 1.3],
    parantes: [[-0.27, -0.17]], cPint: [-2.0, -1.36], juntas: [0.98, -0.2, -1.22],
    faro: { y0: 0.72, y1: 0.86, z0: 0.44, z1: 0.8 }, stop: { y0: 0.82, y1: 1.08, z0: 0.6, z1: 0.82 },
    parrilla: { y0: 0.68, y1: 0.78, z: 0.4 }, toma: { y0: 0.3, y1: 0.47, z: 0.55 }, patF: 0.52, patR: 0.72,
  },
  // Pickup doble cabina (≈5,3 m)
  pickup: {
    xr: -2.65, xf: 2.65, ancho: 1.86, radioF: 0.42, radioR: 0.12, nF: 4,
    techo: [[-2.65, 0.78], [-2.62, 1.08], [-1.02, 1.1], [-0.98, 1.74], [-0.86, 1.82], [0.55, 1.83], [0.78, 1.75], [1.32, 1.26], [2.2, 1.17], [2.56, 1.12], [2.65, 0.98]],
    cintura: [[-2.65, 0.74], [-2.6, 1.04], [-1.0, 1.05], [2.3, 1.12], [2.65, 0.94]],
    piso: [[-2.65, 0.58], [-2.55, 0.48], [2.4, 0.46], [2.65, 0.6]],
    ruedas: { x: [1.56, -1.52], r: 0.385, ancho: 0.26 },
    inv: [-0.99, 1.32], techoPint: [-0.84, 0.76],
    parantes: [[0.08, 0.2], [-0.99, -0.86]], juntas: [1.26, 0.14, -0.95],
    faro: { y0: 0.9, y1: 1.03, z0: 0.45, z1: 0.88 }, stop: { y0: 0.72, y1: 1.02, z0: 0.82, z1: 0.92 },
    parrilla: { y0: 0.76, y1: 0.94, z: 0.46 }, toma: { y0: 0.47, y1: 0.58, z: 0.6 }, patF: 0.6, patR: 0.66,
    caja: [-2.58, -1.06],
  },
};
const base = (t: Tipo): Base => (t === 'taxi' ? 'hatch' : t);

/** Sección del auto: piso → costado abombado → hombro (cintura). */
const INF_AUTO: Control[] = [[0, 0, 0], [0.82, 0, 0.08], [0.955, 0.07, 0.2], [0.995, 0.3, 0.4], [1, 0.6, 0.65], [0.99, 0.87, 0.88], [0.965, 1, 1]];

function cuerpoAuto(md: ModeloAuto): Cuerpo {
  const techo = (x: number) => evalCurva(md.techo, x);
  const cin = (x: number) => Math.min(evalCurva(md.cintura, x), techo(x) - 0.045);
  return crearCuerpo({
    xr: md.xr, xf: md.xf, paso: 0.035, sub: 3, suavizado: 3,
    hw: planta(md.xr, md.xf, md.ancho, md.radioF, md.radioR, md.nF ?? 2.4, md.nR ?? (md.caja ? 5 : 2.6)),
    techo, cintura: cin,
    piso: pisoConArcos(md.piso, md.ruedas.x, md.ruedas.r - 0.02, md.ruedas.r + 0.075),
    inferior: INF_AUTO,
    superior: (x) => {
      // el techo se angosta más donde el invernadero es alto (laterales que caen hacia adentro)
      const rw = 0.9 - 0.17 * clamp01((techo(x) - cin(x)) / 0.42);
      return [[0.965, 0, 0], [0.9, 0.06, 0.04], [(0.9 + rw) / 2 + 0.02, 0.5, 0.27], [rw, 0.93, 0.5], [rw - 0.08, 0.988, 0.62], [0.42, 1, 0.8], [0, 1, 1]];
    },
  });
}

/** Vidrios con burletes y parantes (u: a lo largo del invernadero, v: de la cintura al eje del techo). */
function texVidrios(t: Base, md: ModeloAuto) {
  const [a, b] = md.inv, L = b - a;
  const W = 1024, H = 256;
  const U = (x: number) => ((x - a) / L) * W, V = (v: number) => H - v * H;
  const dibujar = (ctx: CanvasRenderingContext2D, vidrio: string, negro: string, reflejo: boolean) => {
    ctx.fillStyle = vidrio; ctx.fillRect(0, 0, W, H);
    if (reflejo) {
      const g = ctx.createLinearGradient(0, V(0.5), 0, V(0.05));
      g.addColorStop(0, 'rgba(120,130,140,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, V(0.5), W, V(0.05) - V(0.5));
    }
    ctx.fillStyle = negro;
    ctx.fillRect(0, V(0.075), W, H); // burlete inferior
    ctx.fillRect(0, V(0.5), W, 0.07 * H); // burlete superior / parante A
    ctx.fillRect(0, V(0.44), W, 0.025 * H);
    for (const [x0, x1] of md.parantes) ctx.fillRect(U(x0), V(0.5), U(x1) - U(x0), V(0.04) - V(0.5));
    // serigrafía negra en el borde de parabrisas y luneta
    for (const x of md.techoPint) ctx.fillRect(U(x) - (0.08 * W) / L, 0, (0.16 * W) / L, V(0.5));
    ctx.fillRect(0, 0, (0.05 * W) / L, H);
    ctx.fillRect(W - (0.05 * W) / L, 0, (0.05 * W) / L, H);
  };
  return {
    map: tex('vid' + t, () => clampTex(textura(lienzo(W, H, (ctx) => dibujar(ctx, '#161c21', '#0b0c0d', true))))),
    rough: tex('vidR' + t, () => clampTex(textura(lienzo(W, H, (ctx) => dibujar(ctx, 'rgb(0,14,0)', 'rgb(0,150,0)', false)), false))),
  };
}

interface GeosAuto {
  cuerpo: THREE.BufferGeometry;
  cu: Cuerpo;
  negros: THREE.BufferGeometry[];
  faros: THREE.BufferGeometry[];
  stops: THREE.BufferGeometry[];
  parrillas: THREE.BufferGeometry[];
  patentes: THREE.BufferGeometry[];
  manijas: THREE.BufferGeometry[];
  calco?: THREE.BufferGeometry[];
  lunetas: THREE.BufferGeometry[];
}
const GEOS: Partial<Record<Tipo, GeosAuto>> = {};
function geosAuto(t: Tipo): GeosAuto {
  const c = GEOS[t];
  if (c) return c;
  const md = MODELOS[base(t)];
  const prev = t === 'taxi' ? GEOS.hatch : undefined;
  const cu = prev?.cu ?? cuerpoAuto(md);
  const [ia, ib] = md.inv, [ta, tb] = md.techoPint;
  // 0 pintura · 1 vidrio · 2 negro (zócalos, burlete de cintura, caja de la pickup)
  const cuerpo = prev?.cuerpo ?? geoCuerpo(cu, (x: number, p: PuntoAnillo) => {
    if (p.region === 0) return p.v < 0.1 ? 2 : 0;
    if (md.caja && x > md.caja[0] && x < md.caja[1] && p.v > 0.2) return 2;
    if (x < ia || x > ib) return 0;
    if (p.v < 0.035) return 2;
    if (p.v >= 0.5 && x > ta && x < tb) return 0;
    if (p.v < 0.5 && md.cPint && x > md.cPint[0] && x < md.cPint[1]) return 0;
    return 1;
  }, (x, _y, _z, p) => [clamp01((x - ia) / (ib - ia)), p.v]);

  const negros: THREE.BufferGeometry[] = [], manijas: THREE.BufferGeometry[] = [];
  const zocalo = evalCurva(md.piso, 0) + 0.12;
  for (const lado of [1, -1] as const) {
    for (const x of md.juntas) {
      const yTop = evalCurva(md.cintura, x) - 0.02;
      negros.push(calcoLado(cu, x - 0.004, x + 0.004, zocalo, yTop, lado, 0.003, 1, 8));
    }
    for (const x of md.juntas.slice(1)) {
      const y = evalCurva(md.cintura, x) - 0.09;
      manijas.push(calcoLado(cu, x + 0.08, x + 0.25, y, y + 0.04, lado, 0.008, 2, 1));
    }
  }
  const faros: THREE.BufferGeometry[] = [], stops: THREE.BufferGeometry[] = [], parrillas: THREE.BufferGeometry[] = [], patentes: THREE.BufferGeometry[] = [];
  const hw = md.ancho / 2;
  const { faro: f, stop: st } = md;
  for (const s of [1, -1] as const) {
    // con z0 > z1 el calco queda espejado: el lado externo de la óptica siempre hacia afuera
    faros.push(calcoExtremo(cu, s * f.z0 * hw, s * f.z1 * hw, f.y0, f.y1, 1, 0.004, 10, 3));
    stops.push(calcoExtremo(cu, s * st.z1 * hw, s * st.z0 * hw, st.y0, st.y1, -1, 0.004, 10, 3));
  }
  parrillas.push(calcoExtremo(cu, -md.parrilla.z * hw, md.parrilla.z * hw, md.parrilla.y0, md.parrilla.y1, 1, 0.008, 12, 3));
  parrillas.push(calcoExtremo(cu, -md.toma.z * hw, md.toma.z * hw, md.toma.y0, md.toma.y1, 1, 0.008, 12, 3));
  // difusor/zócalo trasero oscuro
  const yb = evalCurva(md.piso, md.xr + 0.3);
  negros.push(calcoExtremo(cu, -0.8 * hw, 0.8 * hw, yb + 0.02, yb + 0.13, -1, 0.003, 12, 2));
  patentes.push(calcoExtremo(cu, -0.2, 0.2, md.patF, md.patF + 0.13, 1, 0.014, 4, 1));
  patentes.push(calcoExtremo(cu, -0.2, 0.2, md.patR, md.patR + 0.13, -1, 0.014, 4, 1));
  const lunetas: THREE.BufferGeometry[] = [];
  if (md.lunetaPorton) {
    const [lz, ly0, ly1] = md.lunetaPorton;
    negros.push(calcoExtremo(cu, -lz - 0.03, lz + 0.03, ly0 - 0.03, ly1 + 0.03, -1, 0.012, 12, 10));
    lunetas.push(calcoExtremo(cu, -lz, lz, ly0, ly1, -1, 0.022, 12, 10));
  }
  let calco: THREE.BufferGeometry[] | undefined;
  if (t === 'taxi') calco = ([1, -1] as const).map((lado) => calcoLado(cu, -0.15, 0.75, 0.46, 0.82, lado, 0.005, 8, 3));
  const res = { cuerpo, cu, negros, faros, stops, parrillas, patentes, manijas, calco, lunetas };
  GEOS[t] = res;
  return res;
}

// ───────────────────────────── Ruedas ─────────────────────────────

const GEO_RUEDA = new Map<string, { cubierta: THREE.BufferGeometry; llanta: THREE.BufferGeometry; disco: THREE.BufferGeometry }>();
function geoRueda(r: number, ancho: number) {
  const k = r + '|' + ancho;
  const c = GEO_RUEDA.get(k);
  if (c) return c;
  // cubierta: perfil con balón y hombros redondeados
  const a = ancho / 2, ri = r * 0.64;
  const perfil: [number, number][] = [[ri, -a * 0.82], [r * 0.8, -a * 0.98], [r * 0.93, -a * 0.94], [r * 0.985, -a * 0.72], [r, -a * 0.35], [r, a * 0.35], [r * 0.985, a * 0.72], [r * 0.93, a * 0.94], [r * 0.8, a * 0.98], [ri, a * 0.82]];
  let cubierta: THREE.BufferGeometry = new THREE.LatheGeometry(perfil.map(([x, y]) => new THREE.Vector2(x, y)), 36);
  cubierta.rotateX(Math.PI / 2);
  cubierta.deleteAttribute('uv'); cubierta.deleteAttribute('normal');
  cubierta = mergeVertices(cubierta, 1e-5); cubierta.computeVertexNormals();
  // llanta: aro hundido, 5 rayos y cubo
  const partes: THREE.BufferGeometry[] = [];
  const aro = new THREE.CylinderGeometry(ri, ri * 0.96, a * 1.5, 30, 1, true); aro.rotateX(Math.PI / 2); partes.push(aro);
  const pestana = new THREE.TorusGeometry(ri * 0.98, 0.012, 6, 30); pestana.translate(0, 0, a * 0.72); partes.push(pestana);
  const cubo = new THREE.CylinderGeometry(ri * 0.2, ri * 0.26, 0.05, 14); cubo.rotateX(Math.PI / 2); cubo.translate(0, 0, a * 0.5); partes.push(cubo);
  for (let i = 0; i < 5; i++) {
    const rayo = new THREE.CylinderGeometry(ri * 0.07, ri * 0.13, ri * 0.78, 6);
    rayo.translate(0, ri * 0.55, 0);
    rayo.rotateX(-0.12);
    rayo.translate(0, 0, a * 0.48);
    rayo.rotateZ((i / 5) * Math.PI * 2);
    partes.push(rayo);
  }
  const llanta = mergeSimpleGeos(partes);
  const disco = new THREE.CircleGeometry(ri * 0.95, 24); disco.translate(0, 0, a * 0.05);
  const res = { cubierta, llanta, disco };
  GEO_RUEDA.set(k, res);
  return res;
}
function mergeSimpleGeos(gs: THREE.BufferGeometry[]) {
  const ng = gs.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; });
  const total = ng.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let o = 0;
  for (const g of ng) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

function Rueda({ p, r, ancho, lado, llantaMat }: { p: V3; r: number; ancho: number; lado: 1 | -1; llantaMat: THREE.Material }) {
  const grupo = useGrupo();
  const goma = matGrupo(grupo, 'gomaCubierta', () => new THREE.MeshStandardMaterial({ color: '#1e1f21', roughness: 0.88 }));
  const fondo = matGrupo(grupo, 'fondoLlanta', () => new THREE.MeshStandardMaterial({ color: '#2a2c2f', roughness: 0.6, metalness: 0.5 }));
  const g = geoRueda(r, ancho);
  return (
    <group position={p} scale={[1, 1, lado]}>
      <mesh geometry={g.cubierta} material={goma} castShadow />
      <mesh geometry={g.llanta} material={llantaMat} />
      <mesh geometry={g.disco} material={fondo} />
    </group>
  );
}

// ───────────────────────────── Haz de faros y sombra ─────────────────────────────

function HazFaros({ x, y = 0.55 }: { x: number; y?: number }) {
  const m = useMat();
  return (
    <mesh position={[x + 4, y, 0]} rotation={[0, 0, -Math.PI / 2]} material={m.conoLuz}>
      <cylinderGeometry args={[1.5, 0.25, 8, 16, 1, true]} />
    </mesh>
  );
}

function Sombra({ largo, ancho }: { largo: number; ancho: number }) {
  const grupo = useGrupo();
  const mat = matGrupo(grupo, 'sombra', () => new THREE.MeshBasicMaterial({ map: sombraContacto(), color: '#000', transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -4 }));
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} material={mat} renderOrder={1}>
      <planeGeometry args={[largo * 1.08, ancho * 1.3]} />
    </mesh>
  );
}

const GEO_ESPEJO = (() => {
  let g: THREE.BufferGeometry = new THREE.SphereGeometry(1, 14, 10);
  g.scale(0.07, 0.065, 0.11);
  g.deleteAttribute('uv');
  g = mergeVertices(g); g.computeVertexNormals();
  return g;
})();

/** Materiales comunes de autos y colectivos. */
function useMatsVehiculo() {
  const grupo = useGrupo();
  return useMemo(() => ({
    vidrio: matGrupo(grupo, 'vidrioAuto', () => new THREE.MeshPhysicalMaterial({ color: '#1a2026', metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 })),
    negro: matGrupo(grupo, 'negroMate', () => new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.7 })),
    negroBrillo: matGrupo(grupo, 'negroBrillo', () => new THREE.MeshPhysicalMaterial({ color: '#0d0e10', roughness: 0.25, clearcoat: 0.8 })),
    cromo: matGrupo(grupo, 'cromo', () => new THREE.MeshStandardMaterial({ color: '#c8cdd2', metalness: 1, roughness: 0.18 })),
    llanta: matGrupo(grupo, 'llanta', () => new THREE.MeshStandardMaterial({ color: '#b4b9be', metalness: 0.9, roughness: 0.3 })),
    patente: matGrupo(grupo, 'patente', () => new THREE.MeshStandardMaterial({ map: patente(), roughness: 0.5 })),
    parrilla: matGrupo(grupo, 'parrilla', () => new THREE.MeshStandardMaterial({ map: texParrilla(), roughness: 0.55, metalness: 0.2 })),
    faro: matGrupo(grupo, 'faroAuto', () => {
      const m = new THREE.MeshStandardMaterial({ map: texFaro(), alphaTest: 0.5, metalness: 0.7, roughness: 0.12, emissive: '#fff2d2', emissiveMap: texFaroLuz(), emissiveIntensity: brilloFaro });
      opticas.add(m);
      return m;
    }),
    stop: matGrupo(grupo, 'stopAuto', () => {
      const m = new THREE.MeshPhysicalMaterial({ map: texStop(), alphaTest: 0.5, roughness: 0.15, clearcoat: 1, emissive: '#ff2418', emissiveMap: texStopLuz(), emissiveIntensity: brilloStop });
      stops.add(m);
      return m;
    }),
  }), [grupo]);
}

// ───────────────────────────── Auto ─────────────────────────────

const COLORES_AUTO = ['#7c8286', '#c9ccce', '#eceeee', '#1d1f22', '#6e1c22', '#253f66', '#9a9a92'];
const TIPOS: Tipo[] = ['sedan', 'hatch', 'pickup', 'taxi', 'sedan', 'hatch', 'hatch'];

export const Auto = forwardRef<THREE.Group, { pintura?: number; position?: V3; rotation?: V3; haz?: boolean }>(function Auto(
  { pintura = 0, position, rotation, haz = true },
  ref,
) {
  const grupo = useGrupo();
  const ver = useEscena((s) => s.vehiculos);
  const mv = useMatsVehiculo();
  const tipo = TIPOS[pintura % TIPOS.length];
  const bt = base(tipo);
  const md = MODELOS[bt];
  const g = geosAuto(tipo);
  const color = tipo === 'taxi' ? '#f2c318' : COLORES_AUTO[pintura % COLORES_AUTO.length];
  const pint = matGrupo(grupo, 'pint' + color, () => pinturaAuto(color));
  const vidrios = matGrupo(grupo, 'vidrios' + bt, () => {
    const t = texVidrios(bt, md);
    return new THREE.MeshPhysicalMaterial({ map: t.map, roughnessMap: t.rough, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 });
  });
  const calco = matGrupo(grupo, 'taxi', () => new THREE.MeshStandardMaterial({ map: calcoTaxi(), transparent: true, alphaTest: 0.3, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  const cuerpoMats = useMemo(() => [pint, vidrios, mv.negro], [pint, vidrios, mv.negro]);
  const yR = md.ruedas.r;
  const xEsp = md.inv[1] - 0.16, yEsp = evalCurva(md.cintura, xEsp) + 0.1;
  const zEsp = g.cu.zLado(xEsp, yEsp - 0.12) + 0.075;
  return (
    <group ref={ref} position={position} rotation={rotation} visible={ver} userData={{ vehiculo: true, movil: haz }}>
      {haz && <HazFaros x={md.xf} y={md.faro.y0} />}
      <Sombra largo={md.xf - md.xr} ancho={md.ancho} />
      <mesh geometry={g.cuerpo} material={cuerpoMats} castShadow receiveShadow />
      {g.negros.map((v, i) => <mesh key={'n' + i} geometry={v} material={mv.negro} />)}
      {g.manijas.map((v, i) => <mesh key={'m' + i} geometry={v} material={tipo === 'pickup' ? mv.cromo : mv.negroBrillo} />)}
      {g.faros.map((v, i) => <mesh key={'f' + i} geometry={v} material={mv.faro} />)}
      {g.stops.map((v, i) => <mesh key={'s' + i} geometry={v} material={mv.stop} />)}
      {g.parrillas.map((v, i) => <mesh key={'p' + i} geometry={v} material={mv.parrilla} />)}
      {g.patentes.map((v, i) => <mesh key={'pt' + i} geometry={v} material={mv.patente} />)}
      {g.calco?.map((v, i) => <mesh key={'c' + i} geometry={v} material={calco} />)}
      {g.lunetas.map((v, i) => <mesh key={'l' + i} geometry={v} material={mv.vidrio} />)}
      {/* pasaruedas interiores oscuros */}
      {md.ruedas.x.map((x) => <Caja key={'w' + x} p={[x, yR + 0.16, 0]} s={[yR * 2.3, yR * 1.1, md.ancho - 0.3]} m={mv.negro} sombra={false} />)}
      {/* espejos retrovisores: carcasa ovalada sobre un brazo corto */}
      {[1, -1].map((s) => (
        <group key={'e' + s} position={[xEsp, yEsp, s * zEsp]}>
          <mesh geometry={GEO_ESPEJO} material={tipo === 'pickup' ? mv.cromo : pint} castShadow />
          <Caja p={[0.03, -0.05, -s * 0.06]} s={[0.09, 0.035, 0.1]} m={mv.negro} sombra={false} />
          <mesh position={[-0.062, 0, 0]} rotation={[0, -Math.PI / 2, 0]} material={mv.vidrio}>
            <circleGeometry args={[0.055, 14]} />
          </mesh>
        </group>
      ))}
      {md.ruedas.x.flatMap((x) => ([1, -1] as const).map((s) => (
        <Rueda key={x + '_' + s} p={[x, yR, s * (md.ancho / 2 - md.ruedas.ancho / 2 - 0.035)]} r={yR} ancho={md.ruedas.ancho} lado={s} llantaMat={mv.llanta} />
      )))}
    </group>
  );
});

// ───────────────────────────── Colectivo ─────────────────────────────

const L_BUS = 11.8, W_BUS = 2.5, Y0_BUS = 0.36, H_BUS = 2.86;
const PX = 160; // píxeles por metro en el ploteo lateral
const RUEDAS_BUS = [L_BUS / 2 - 2.45, -L_BUS / 2 + 3.1];
const CAPA_F = 0.32, CAPA_R = 0.26; // profundidad de los casquetes de frente y cola

/** Ventanillas del costado (x0, x1, y0, y1 desde la base de la carrocería) y puertas vidriadas. */
function ventanasBus(ladoPuertas: boolean) {
  const puertas: [number, number][] = ladoPuertas ? [[L_BUS / 2 - 1.5, L_BUS / 2 - CAPA_F - 0.1], [-0.3, 0.85]] : [];
  const huecos: [number, number][] = ladoPuertas ? puertas : [[L_BUS / 2 - 1.35, L_BUS / 2 - CAPA_F - 0.1]];
  const v: [number, number, number, number][] = [];
  let x = -L_BUS / 2 + CAPA_R + 0.14;
  const fin = L_BUS / 2 - CAPA_F - 0.1;
  while (x < fin - 0.2) {
    const x1 = Math.min(x + 1.35, fin);
    const h = huecos.find(([a, b]) => x1 > a && x < b);
    if (h) { if (h[0] - x > 0.4) v.push([x, h[0] - 0.08, 1.28, 2.42]); x = h[1] + 0.08; continue; }
    v.push([x, x1 - 0.08, 1.28, 2.42]);
    x = x1;
  }
  if (!ladoPuertas) v.push([L_BUS / 2 - 1.35, L_BUS / 2 - CAPA_F - 0.14, 1.28, 2.42]); // ventanilla del conductor
  const hojas: [number, number, number, number][] = [];
  for (const [a, b] of puertas) for (const [p0, p1] of [[a + 0.06, (a + b) / 2 - 0.03], [(a + b) / 2 + 0.03, b - 0.06]]) hojas.push([p0, p1, 0.2, 2.55]);
  return { ventanas: v, puertas, hojas };
}

interface Livery { base: string; claro: string; franja: string }
function livery(color: string): Livery {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // amarillos/anaranjados: carrocería amarilla con faja blanca; resto: color pleno con techo y faja claros
  if (hsl.h > 0.1 && hsl.h < 0.2) return { base: '#f0c21c', claro: '#f3f2ec', franja: '#1b4fa0' };
  return { base: color, claro: '#f1efe9', franja: '#1d1d1f' };
}

/** Ploteo lateral del colectivo: marcos de ventanillas, puertas, faja, juntas y suciedad. */
function texLateral(lv: Livery, linea: string, ladoPuertas: boolean) {
  // del lado de las puertas (+z) el frente queda a la derecha del ploteo; del otro lado, a la izquierda
  const espejo = !ladoPuertas;
  const W = Math.round(L_BUS * PX), H = Math.round(H_BUS * PX);
  const X = (m: number) => (m + L_BUS / 2) * PX;
  const Y = (m: number) => H - m * PX; // altura desde la base de la carrocería
  const { ventanas, puertas } = ventanasBus(ladoPuertas);
  const color = lienzo(W, H, (ctx) => {
    if (espejo) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.fillStyle = lv.base; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = lv.claro; ctx.fillRect(0, 0, W, Y(2.5));
    ctx.fillStyle = lv.claro; ctx.fillRect(0, Y(1.2), W, 0.16 * PX);
    ctx.fillStyle = lv.franja; ctx.fillRect(0, Y(1.02), W, 0.07 * PX);
    // marcos negros de ventanillas y puertas (los vidrios van en 3D encima, con reflejos)
    ctx.fillStyle = '#0d0f12';
    for (const [x0, x1, y0, y1] of ventanas) { ctx.beginPath(); ctx.roundRect(X(x0) - 6, Y(y1) - 6, (x1 - x0) * PX + 12, (y1 - y0) * PX + 12, 14); ctx.fill(); }
    for (const [a, b] of puertas) ctx.fillRect(X(a), Y(2.62), (b - a) * PX, 2.5 * PX);
    ctx.fillStyle = '#0a0a0b';
    for (const cx of RUEDAS_BUS) { ctx.beginPath(); ctx.arc(X(cx), Y(0.14), 0.66 * PX, Math.PI, 0); ctx.fill(); }
    ctx.fillStyle = lv.franja === '#1d1d1f' ? '#ffffff' : '#1b2a55'; ctx.font = `bold ${0.42 * PX}px Arial, sans-serif`; ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const xt = X(ladoPuertas ? 2.2 : 3.0);
    ctx.fillText(linea, espejo ? W - xt : xt, Y(0.72));
    ctx.restore();
    // rejilla del motor trasero
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    for (let i = 0; i < 6; i++) ctx.fillRect(X(-L_BUS / 2 + 0.5), Y(0.9 - i * 0.07), 0.9 * PX, 4);
    // juntas de paneles
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let xm = -L_BUS / 2 + 1.5; xm < L_BUS / 2 - 1.5; xm += 1.45) ctx.fillRect(X(xm), Y(1.2), 2, 0.95 * PX);
    ctx.fillRect(0, Y(0.32), W, 2);
    // suciedad y polvo abajo (calles de Jujuy)
    const s = ctx.createLinearGradient(0, Y(0.9), 0, H);
    s.addColorStop(0, 'rgba(90,78,60,0)'); s.addColorStop(1, 'rgba(90,78,60,0.55)');
    ctx.fillStyle = s; ctx.fillRect(0, Y(0.9), W, 0.9 * PX);
    // chorreado de lluvia bajo las ventanillas
    ctx.fillStyle = 'rgba(60,55,45,0.07)';
    for (let i = 0; i < 70; i++) ctx.fillRect((((i * 97) % 100) / 100) * W, Y(1.25), 3, 0.35 * PX * (0.4 + ((i * 37) % 10) / 10));
  });
  return textura(color);
}

/** Frente del colectivo: chapa, alojamiento de ópticas, parrilla, paragolpes. Los vidrios van en 3D. */
function texFrente(lv: Livery) {
  const W = Math.round(W_BUS * PX), H = Math.round(H_BUS * PX);
  const c = lienzo(W, H, (ctx) => {
    ctx.fillStyle = lv.base; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = lv.claro; ctx.fillRect(0, 0, W, 0.4 * PX);
    ctx.fillStyle = '#0c0e10'; ctx.beginPath(); ctx.roundRect(0.06 * PX, 0.49 * PX, W - 0.12 * PX, 1.48 * PX, 18); ctx.fill();
    ctx.fillRect(0.2 * PX, 0.16 * PX, W - 0.4 * PX, 0.32 * PX);
    ctx.fillStyle = lv.franja; ctx.fillRect(0, 2.01 * PX, W, 0.05 * PX);
    ctx.fillStyle = '#1a1b1d'; ctx.fillRect(0.75 * PX, 2.12 * PX, 1.0 * PX, 0.34 * PX);
    ctx.fillStyle = '#333'; for (let i = 0; i < 6; i++) ctx.fillRect(0.78 * PX, (2.15 + i * 0.05) * PX, 0.94 * PX, 3);
    ctx.fillStyle = '#20252a';
    for (const x0 of [0.1, 1.88]) { ctx.beginPath(); ctx.roundRect(x0 * PX, 2.1 * PX, 0.52 * PX, 0.22 * PX, 10); ctx.fill(); }
    ctx.fillStyle = '#18191b'; ctx.fillRect(0, 2.56 * PX, W, 0.3 * PX);
    const s = ctx.createLinearGradient(0, 2.2 * PX, 0, H);
    s.addColorStop(0, 'rgba(90,78,60,0)'); s.addColorStop(1, 'rgba(90,78,60,0.45)');
    ctx.fillStyle = s; ctx.fillRect(0, 2.2 * PX, W, 0.66 * PX);
  });
  return textura(c);
}

function texCola(lv: Livery, linea: string) {
  const W = Math.round(W_BUS * PX), H = Math.round(H_BUS * PX);
  const c = lienzo(W, H, (ctx) => {
    ctx.fillStyle = lv.base; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = lv.claro; ctx.fillRect(0, 0, W, 0.4 * PX);
    ctx.fillStyle = '#0c0e10'; ctx.beginPath(); ctx.roundRect(0.3 * PX, 0.5 * PX, W - 0.6 * PX, 0.8 * PX, 14); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; for (let i = 0; i < 9; i++) ctx.fillRect(0.6 * PX, (1.55 + i * 0.06) * PX, W - 1.2 * PX, 4);
    ctx.fillStyle = '#fff'; ctx.font = `bold ${0.36 * PX}px Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(linea, W / 2, 2.25 * PX);
    ctx.fillStyle = '#18191b'; ctx.fillRect(0, 2.56 * PX, W, 0.3 * PX);
  });
  return textura(c);
}

interface GeosBus { cu: Cuerpo; cuerpo: THREE.BufferGeometry; vidrios: THREE.BufferGeometry[]; cartel: THREE.BufferGeometry; faros: THREE.BufferGeometry[]; stops: THREE.BufferGeometry[] }
let GEO_BUS: GeosBus | null = null;
function geosBus(): GeosBus {
  if (GEO_BUS) return GEO_BUS;
  const L = L_BUS, W = W_BUS, H = H_BUS, y0 = Y0_BUS, xf = L / 2, xr = -L / 2;
  const cu = crearCuerpo({
    xr, xf, paso: 0.05, sub: 3, suavizado: 2,
    hw: planta(xr, xf, W, CAPA_F, CAPA_R, 3.2, 4, 1),
    techo: (x) => evalCurva([[xr, y0 + H - 0.1], [xr + 0.25, y0 + H], [xf - 0.4, y0 + H], [xf, y0 + H - 0.14]], x),
    cintura: () => y0 + 1.2,
    piso: pisoConArcos([[xr, y0 + 0.08], [xr + 0.3, y0], [xf - 0.3, y0], [xf, y0 + 0.06]], RUEDAS_BUS, 0.5, 0.63),
    inferior: [[0, 0, 0], [0.95, 0, 0.1], [0.995, 0.06, 0.3], [1, 0.3, 0.6], [1, 1, 1]],
    superior: () => [[1, 0, 0], [0.996, 0.5, 0.25], [0.986, 0.88, 0.45], [0.955, 0.955, 0.56], [0.86, 0.99, 0.72], [0.5, 1, 0.86], [0, 1, 1]],
  });
  // 0 techo claro · 1 costado puertas · 2 costado ciego · 3 frente · 4 cola · 5 bajos
  const cuerpo = geoCuerpo(cu, (x, p) => {
    if (p.region === 0 && p.v < 0.1) return 5;
    if (p.region === 1 && p.v > 0.56) return 0;
    if (x > xf - CAPA_F) return 3;
    if (x < xr + CAPA_R) return 4;
    return p.lado > 0 ? 1 : 2;
  }, (x, y, z) => {
    const v = (y - y0) / H;
    if (x > xf - CAPA_F) return [(W / 2 - z) / W, v];
    if (x < xr + CAPA_R) return [(z + W / 2) / W, v];
    return [z >= 0 ? (x + L / 2) / L : (L / 2 - x) / L, v];
  });
  const vidrios: THREE.BufferGeometry[] = [];
  for (const lado of [1, -1] as const) {
    const { ventanas, hojas } = ventanasBus(lado > 0);
    for (const [x0, x1, a, b] of [...ventanas, ...hojas]) vidrios.push(calcoLado(cu, x0, x1, y0 + a, y0 + b, lado, 0.012, 4, 6));
  }
  // parabrisas partido y luneta
  for (const [u0, u1] of [[0.12, 1.22], [1.28, 2.38]]) vidrios.push(calcoExtremo(cu, W / 2 - u1, W / 2 - u0, y0 + H - 1.93, y0 + H - 0.53, 1, 0.01, 8, 6));
  vidrios.push(calcoExtremo(cu, -W / 2 + 0.36, W / 2 - 0.36, y0 + H - 1.24, y0 + H - 0.56, -1, 0.01, 8, 3));
  const cartel = calcoExtremo(cu, -W / 2 + 0.28, W / 2 - 0.28, y0 + H - 0.44, y0 + H - 0.2, 1, 0.012, 8, 2);
  const faros: THREE.BufferGeometry[] = [], stops: THREE.BufferGeometry[] = [];
  for (const s of [1, -1] as const) {
    faros.push(calcoExtremo(cu, s * (W / 2 - 0.1), s * (W / 2 - 0.64), y0 + H - 2.33, y0 + H - 2.11, 1, 0.008, 6, 2));
    stops.push(calcoExtremo(cu, s * (W / 2 - 0.1), s * (W / 2 - 0.3), y0 + 0.4, y0 + 1.0, -1, 0.008, 2, 4));
  }
  GEO_BUS = { cu, cuerpo, vidrios, cartel, faros, stops };
  return GEO_BUS;
}

export const Colectivo = forwardRef<THREE.Group, { linea?: string; destino?: string; color?: string; position?: V3; rotation?: V3 }>(
  function Colectivo({ linea = '15', destino = 'CENTRO', color = '#C62828', position, rotation }, ref) {
    const m = useMat();
    const grupo = useGrupo();
    const ver = useEscena((s) => s.vehiculos);
    const mv = useMatsVehiculo();
    const cartel = useCartel(`${linea}  ${destino}`, '#ffb020', '#0b0b0b', 1024, 96);
    const gb = geosBus();
    const mats = useMemo(() => {
      const lv = livery(color);
      const k = `${color}|${linea}`;
      const pintura = (t: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.38, metalness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.12 });
      return [
        matGrupo(grupo, 'busChapa' + lv.claro, () => new THREE.MeshPhysicalMaterial({ color: lv.claro, metalness: 0.2, roughness: 0.45, clearcoat: 0.5 })),
        matGrupo(grupo, `busLadoP|${k}`, () => pintura(texLateral(lv, linea, true))),
        matGrupo(grupo, `busLadoC|${k}`, () => pintura(texLateral(lv, linea, false))),
        matGrupo(grupo, 'busFrente' + k, () => pintura(texFrente(lv))),
        matGrupo(grupo, 'busCola' + k, () => pintura(texCola(lv, linea))),
        mv.negro,
      ];
    }, [color, linea, grupo, mv.negro]);
    const L = L_BUS, W = W_BUS, H = H_BUS, y0 = Y0_BUS;
    const xF = gb.cu.xExtremo(y0 + 0.2, 0, 1), xR = gb.cu.xExtremo(y0 + 0.2, 0, -1);
    return (
      <group ref={ref} position={position} rotation={rotation} visible={ver} userData={{ vehiculo: true, movil: true }}>
        <HazFaros x={L / 2} y={0.62} />
        <Sombra largo={L} ancho={W} />
        <mesh geometry={gb.cuerpo} material={mats} castShadow receiveShadow />
        {gb.vidrios.map((v, i) => <mesh key={'v' + i} geometry={v} material={mv.vidrio} />)}
        <mesh geometry={gb.cartel} material={cartel} />
        {gb.faros.map((v, i) => <mesh key={'f' + i} geometry={v} material={mv.faro} />)}
        {gb.stops.map((v, i) => <mesh key={'s' + i} geometry={v} material={m.stopBus} />)}
        {/* paragolpes envolventes */}
        <Caja p={[xF + 0.02, y0 + 0.16, 0]} s={[0.08, 0.28, W - 0.1]} m={mv.negro} sombra={false} />
        <Caja p={[xR - 0.02, y0 + 0.16, 0]} s={[0.08, 0.28, W - 0.1]} m={mv.negro} sombra={false} />
        {/* espejos tipo "orejas" */}
        {[1, -1].map((s) => (
          <group key={'e' + s} position={[L / 2 - 0.1, y0 + H - 0.4, s * (W / 2 + 0.05)]}>
            <Caja p={[0.22, 0.08, s * 0.05]} s={[0.42, 0.035, 0.035]} m={mv.negro} sombra={false} />
            <Caja p={[0.42, -0.25, s * 0.08]} s={[0.07, 0.5, 0.24]} m={mv.negro} sombra={false} />
          </group>
        ))}
        {/* equipo de aire y escotillas del techo */}
        <Caja p={[-1.2, y0 + H + 0.1, 0]} s={[2.4, 0.2, 1.7]} m={m.plasticoGris} />
        {[-3.9, 2.4].map((x) => <Caja key={x} p={[x, y0 + H + 0.03, 0]} s={[0.9, 0.06, 0.9]} m={m.plasticoGris} />)}
        {/* pasaruedas interiores y ruedas (traseras duales) */}
        {RUEDAS_BUS.map((x) => <Caja key={'w' + x} p={[x, 0.72, 0]} s={[1.2, 0.5, W - 0.3]} m={mv.negro} sombra={false} />)}
        {([1, -1] as const).flatMap((s) => [
          <Rueda key={'f' + s} p={[RUEDAS_BUS[0], 0.5, s * (W / 2 - 0.17)]} r={0.5} ancho={0.3} lado={s} llantaMat={mv.llanta} />,
          <Rueda key={'t' + s} p={[RUEDAS_BUS[1], 0.5, s * (W / 2 - 0.17)]} r={0.5} ancho={0.3} lado={s} llantaMat={mv.llanta} />,
          <Rueda key={'ti' + s} p={[RUEDAS_BUS[1], 0.5, s * (W / 2 - 0.49)]} r={0.5} ancho={0.3} lado={s} llantaMat={mv.negro} />,
        ])}
      </group>
    );
  },
);
