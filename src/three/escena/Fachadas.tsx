import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { T, MEDIO_LARGO, tramos as tramosVereda } from '../../config/trazado';
import { useEscena } from '../../store/useEscena';
import { aleatorio } from '../util/geometria';
import { lienzo, textura } from '../util/texturas';
import { conFoto } from '../util/fotos';
import { useMat } from '../util/materiales';
import { Arbol, Caja, Cartel } from './Elementos';

const COLORES = ['#d8cfc0', '#c9b9a3', '#b9b3aa', '#e2ddd3', '#a89482', '#cfc6b8', '#9fa4a6', '#c7a98b', '#e6e1d6'];
const TOLDOS = ['#3e4a52', '#6b2e2e', '#2f4a3a', '#4a4036', '#5b5f63'];
const LETREROS = ['#7c2320', '#1f4a3a', '#1d3b6e', '#2b2b2d', '#8a5a1e', '#35506b'];
const RUBROS = ['FARMACIA', 'PANADERÍA', 'KIOSCO', 'ÓPTICA', 'LIBRERÍA', 'FERRETERÍA', 'ROTISERÍA', 'BAZAR', 'CAFÉ', 'ZAPATERÍA', 'VERDULERÍA', 'HELADERÍA', 'CONSULTORIO', 'INDUMENTARIA', 'ELECTRO', 'MUEBLERÍA'];

type Detalle = 'marquesina' | 'rejas' | 'columnas' | 'historica' | 'arcos' | 'institucional' | 'balcones' | 'gastro';

interface Edificio {
  x: number; ancho: number; alto: number; pisos: number; color: string; lado: 1 | -1;
  rubro: string; toldo: string | null; semilla: number;
  /** Numeración municipal sobre Av. Fascio (se pinta junto a la puerta). */
  numero?: number;
  /** Planta baja residencial (puerta y ventanas con reja) en lugar de vidriera comercial. */
  vivienda?: boolean;
  /** Rasgo arquitectónico modelado en 3D sobre el frente. */
  detalle?: Detalle;
}

/**
 * Arma los frentes con volumen real: vanos hundidos en el muro, marcos, antepechos, cortinas, puertas, cornisas,
 * parapetos y techos. Todo lo que comparte material termina en una sola malla (pocas llamadas de dibujo).
 */
type Clave = string;
type V3 = [number, number, number];
class Obra {
  private b = new Map<Clave, { p: number[]; n: number[]; u: number[] }>();
  /** Cuadrilátero a-b-c-d con normal `n`; las UV van en metros sobre el plano. */
  cara(k: Clave, a: V3, b: V3, c: V3, d: V3, n: V3) {
    let g = this.b.get(k);
    if (!g) this.b.set(k, (g = { p: [], n: [], u: [] }));
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cruz = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
    const uv = (q: V3) => (Math.abs(n[1]) > 0.7 ? [q[0], q[2]] : Math.abs(n[0]) > 0.7 ? [q[2], q[1]] : [q[0], q[1]]);
    for (const q of cruz > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) { g.p.push(...q); g.n.push(...n); g.u.push(...uv(q)); }
  }
  caja(k: Clave, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, sinFondo = true) {
    this.cara(k, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    this.cara(k, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]);
    this.cara(k, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
    this.cara(k, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    this.cara(k, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    if (!sinFondo) this.cara(k, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  }
  mallas() {
    return [...this.b].map(([clave, g]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
      return { clave, geo };
    });
  }
}
interface Vano { x0: number; x1: number; y0: number; y1: number; tipo: 'ventana' | 'puerta' | 'vidriera' | 'balcon' | 'arco' }

const PB = 4.2, PISO = 3.1, PARAPETO = 0.6;

/** Muro del frente con sus huecos: se reparte en paños entre los bordes de los vanos. */
function muro(o: Obra, k: Clave, x0: number, x1: number, y0: number, y1: number, z: number, vanos: Vano[]) {
  const ys = [...new Set([y0, y1, ...vanos.flatMap((v) => [v.y0, v.y1])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b);
  for (let j = 0; j + 1 < ys.length; j++) {
    const ya = ys[j], yb = ys[j + 1], medio = (ya + yb) / 2;
    let x = x0;
    for (const v of vanos.filter((q) => q.y0 < medio && q.y1 > medio).sort((a, b) => a.x0 - b.x0)) {
      if (v.x0 > x) o.cara(k, [x, ya, z], [v.x0, ya, z], [v.x0, yb, z], [x, yb, z], [0, 0, -1]);
      x = v.x1;
    }
    if (x1 > x) o.cara(k, [x, ya, z], [x1, ya, z], [x1, yb, z], [x, yb, z], [0, 0, -1]);
  }
}

function construir(o: Obra, e: Edificio) {
  const F = T.lineaFachada, fondo = F + T.profundidadManzana, r = aleatorio(e.semilla * 13 + 1);
  const x0 = e.x - e.ancho / 2 + 0.01, x1 = e.x + e.ancho / 2 - 0.01, w = x1 - x0, k = `muro:${e.color}`;
  const techo = e.alto - PARAPETO;
  const vanos: Vano[] = [];
  const nPB = Math.max(2, Math.round(w / 3.4)), iPuerta = Math.floor(nPB / 2);
  if (e.vivienda) {
    for (let i = 0; i < nPB; i++) {
      const cx = x0 + (w * (i + 0.5)) / nPB, puerta = i === iPuerta, a = puerta ? 0.62 : Math.min(0.85, (w / nPB) * 0.3);
      vanos.push({ x0: cx - a, x1: cx + a, y0: puerta ? T.alturaCordon : 1.05, y1: puerta ? 2.75 : 2.85, tipo: puerta ? 'puerta' : e.detalle === 'arcos' ? 'arco' : 'ventana' });
    }
  } else {
    const n = Math.max(1, Math.round(w / 4.6));
    for (let i = 0; i < n; i++) {
      const a = x0 + (w * i) / n + 0.3, b = x0 + (w * (i + 1)) / n - 0.3;
      vanos.push({ x0: a, x1: b, y0: T.alturaCordon + 0.02, y1: 3.0, tipo: 'vidriera' });
    }
  }
  const nV = Math.max(1, Math.round(w / 3.2));
  for (let p = 0; p < e.pisos; p++) for (let i = 0; i < nV; i++) {
    const cx = x0 + (w * (i + 0.5)) / nV, y = PB + p * PISO, balcon = e.detalle === 'balcones', a = Math.min(0.8, (w / nV) * 0.3);
    vanos.push({ x0: cx - a, x1: cx + a, y0: y + (balcon ? 0.85 : 0.95), y1: y + 2.55, tipo: balcon ? 'balcon' : 'ventana' });
  }
  muro(o, k, x0, x1, 0, e.alto, F, vanos);
  // medianeras, contrafrente, techo hundido detrás del parapeto
  o.cara(k, [x0, 0, F], [x0, e.alto, F], [x0, e.alto, fondo], [x0, 0, fondo], [-1, 0, 0]);
  o.cara(k, [x1, 0, F], [x1, e.alto, F], [x1, e.alto, fondo], [x1, 0, fondo], [1, 0, 0]);
  o.cara(k, [x0, 0, fondo], [x1, 0, fondo], [x1, e.alto, fondo], [x0, e.alto, fondo], [0, 0, 1]);
  const g = 0.16;
  o.cara('losa', [x0 + g, techo, F + g], [x1 - g, techo, F + g], [x1 - g, techo, fondo - g], [x0 + g, techo, fondo - g], [0, 1, 0]);
  for (const [a, b, c, d] of [[x0, x1, F, F + g], [x0, x1, fondo - g, fondo], [x0, x0 + g, F, fondo], [x1 - g, x1, F, fondo]]) o.cara('moldura', [a, e.alto, c], [b, e.alto, c], [b, e.alto, d], [a, e.alto, d], [0, 1, 0]);
  o.cara(k, [x0, techo, F + g], [x1, techo, F + g], [x1, e.alto, F + g], [x0, e.alto, F + g], [0, 0, 1]);
  o.cara(k, [x0, techo, fondo - g], [x1, techo, fondo - g], [x1, e.alto, fondo - g], [x0, e.alto, fondo - g], [0, 0, -1]);
  o.cara(k, [x0 + g, techo, F], [x0 + g, techo, fondo], [x0 + g, e.alto, fondo], [x0 + g, e.alto, F], [1, 0, 0]);
  o.cara(k, [x1 - g, techo, F], [x1 - g, techo, fondo], [x1 - g, e.alto, fondo], [x1 - g, e.alto, F], [-1, 0, 0]);
  // zócalo, cornisa y fajas entre pisos
  if (e.vivienda) for (const [a, b] of [[x0, vanos[iPuerta].x0 - 0.12], [vanos[iPuerta].x1 + 0.12, x1]]) o.caja('zocalo', a, b, 0, 0.75, F - 0.035, F);
  o.caja('moldura', x0, x1, e.alto - 0.24, e.alto + 0.02, F - 0.16, F);
  o.caja('moldura', x0, x1, e.alto - 0.38, e.alto - 0.24, F - 0.08, F);
  for (let p = 0; p < e.pisos; p++) o.caja('moldura', x0, x1, PB + p * PISO - 0.02, PB + p * PISO + 0.14, F - 0.09, F);
  // bajada de agua
  o.caja('metal', x1 - 0.3, x1 - 0.21, 0.2, e.alto - 0.4, F - 0.1, F);

  for (const v of vanos) {
    const h = v.tipo === 'vidriera' ? 0.35 : 0.2, zi = F + h, m = 0.055, marco = v.tipo === 'vidriera' ? 'metal' : 'marco';
    const { x0: a, x1: b, y0: c, y1: d } = v;
    o.cara(k, [a, c, F], [a, d, F], [a, d, zi], [a, c, zi], [1, 0, 0]);
    o.cara(k, [b, c, F], [b, d, F], [b, d, zi], [b, c, zi], [-1, 0, 0]);
    o.cara(k, [a, d, F], [b, d, F], [b, d, zi], [a, d, zi], [0, -1, 0]);
    o.cara('moldura', [a, c, F], [b, c, F], [b, c, zi], [a, c, zi], [0, 1, 0]);
    if (v.tipo === 'puerta') {
      o.cara('madera', [a, c, zi], [b, c, zi], [b, d, zi], [a, d, zi], [0, 0, -1]);
      for (const [p, q] of [[c + 0.2, c + 1.0], [c + 1.15, d - 0.45]]) for (const s of [0, 1]) {
        const xa = a + 0.1 + s * (b - a) / 2, xb = a + (b - a) / 2 - 0.1 + s * (b - a) / 2;
        o.caja('madera', xa, xb, p, q, zi - 0.035, zi);
      }
      o.caja('metal', (a + b) / 2 + 0.06, (a + b) / 2 + 0.1, c + 1.0, c + 1.2, zi - 0.07, zi);
      o.caja('moldura', a - 0.12, a, c, d + 0.12, F - 0.05, F); o.caja('moldura', b, b + 0.12, c, d + 0.12, F - 0.05, F); o.caja('moldura', a, b, d, d + 0.12, F - 0.05, F);
      continue;
    }
    const cerrado = v.tipo === 'vidriera' && !e.numero && r() < 0.28; // los comercios relevados van abiertos
    if (cerrado) { o.cara('cortina', [a, c, zi - 0.12], [b, c, zi - 0.12], [b, d, zi - 0.12], [a, d, zi - 0.12], [0, 0, -1]); continue; }
    o.cara(r() < 0.45 || v.tipo === 'vidriera' ? 'vidrioLuz' : 'vidrio', [a, c, zi], [b, c, zi], [b, d, zi], [a, d, zi], [0, 0, -1]);
    const hojas = v.tipo === 'vidriera' ? Math.max(2, Math.round((b - a) / 1.3)) : 2;
    for (let i = 0; i <= hojas; i++) { const x = a + ((b - a) * i) / hojas; o.caja(marco, Math.max(a, x - m / 2), Math.min(b, x + m / 2), c, d, zi - 0.05, zi); }
    for (const y of [c, d - m, ...(v.tipo === 'vidriera' ? [d - 0.6] : [])]) o.caja(marco, a, b, y, y + m, zi - 0.05, zi);
    if (v.tipo === 'vidriera') { o.caja('zocalo', a, b, c, c + 0.3, zi - 0.08, zi); continue; }
    if (v.tipo !== 'balcon') o.caja('moldura', a - 0.08, b + 0.08, c - 0.09, c, F - 0.09, F); // antepecho
    // persiana de enrollar a distinta altura
    const baja = r();
    if (baja < 0.55) o.cara('cortina', [a, d - (d - c) * (0.12 + baja * 1.3), zi - 0.07], [b, d - (d - c) * (0.12 + baja * 1.3), zi - 0.07], [b, d, zi - 0.07], [a, d, zi - 0.07], [0, 0, -1]);
    if (e.vivienda && c < 2) { // reja en planta baja
      const n = Math.round((b - a) / 0.13);
      for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; o.caja('reja', x - 0.009, x + 0.009, c, d, F - 0.045, F - 0.025); }
      for (const y of [c + 0.1, (c + d) / 2, d - 0.1]) o.caja('reja', a - 0.03, b + 0.03, y, y + 0.03, F - 0.05, F - 0.02);
    } else if (c > PB && r() < 0.25) { // aire acondicionado bajo la ventana
      const x = b + 0.45;
      if (x + 0.45 < x1) { o.caja('chapaBlanca', x - 0.4, x + 0.4, c - 0.1, c + 0.48, F - 0.34, F - 0.04, false); o.caja('metal', x - 0.2, x + 0.2, c, c + 0.38, F - 0.35, F - 0.34); }
    }
  }
  // azotea: tanque sobre dados, cuarto y antena
  const tx = x0 + w * (0.25 + r() * 0.5), tz = F + 6 + r() * 5;
  o.caja(k, tx - 0.8, tx + 0.8, techo, techo + 0.9, tz - 0.8, tz + 0.8, false);
  o.caja('chapaBlanca', tx - 0.55, tx + 0.55, techo + 0.9, techo + 2.0, tz - 0.55, tz + 0.55, false);
  if (e.pisos > 0 && r() < 0.6) { const cx = x0 + 1.8 + r() * (w - 3.6); o.caja(k, cx - 1.5, cx + 1.5, techo, techo + 2.4, fondo - 4, fondo - 0.3, false); }
  if (r() < 0.5) { const ax = x0 + 1 + r() * (w - 2); o.caja('metal', ax - 0.02, ax + 0.02, techo, techo + 3, F + 2, F + 2.04); for (const y of [2.5, 2.75, 3]) o.caja('metal', ax - 0.5, ax + 0.5, techo + y - 0.03, techo + y, F + 2, F + 2.03); }
}

const texPersiana = () => textura(lienzo(64, 256, (ctx, w, h) => {
  for (let y = 0; y < h; y += 16) { const g = ctx.createLinearGradient(0, y, 0, y + 16); g.addColorStop(0, '#8f8b82'); g.addColorStop(0.3, '#d9d5ca'); g.addColorStop(0.85, '#c4bfb3'); g.addColorStop(1, '#6b675f'); ctx.fillStyle = g; ctx.fillRect(0, y, w, 16); }
}));

/** Vidrio visto de afuera: interior oscuro con cortinas insinuadas (refleja el cielo por el entorno). */
const texInterior = (luz: boolean) => {
  const r = aleatorio(luz ? 3 : 8);
  const t = textura(lienzo(512, 256, (ctx, w, h) => {
    ctx.fillStyle = luz ? '#b98f5c' : '#1c2329'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { const c = luz ? `rgba(${200 + r() * 55},${150 + r() * 70},${90 + r() * 60},.35)` : `rgba(${90 + r() * 90},${92 + r() * 80},${90 + r() * 70},.16)`; ctx.fillStyle = c; ctx.fillRect(r() * w, r() * h * 0.6, 8 + r() * 46, 40 + r() * h); }
  }));
  t.repeat.set(1 / 4, 1 / 3.1);
  return t;
};

const comunes: Record<string, () => THREE.MeshStandardMaterial> = {
  moldura: () => conFoto(new THREE.MeshStandardMaterial({ color: '#e3ddd1', roughness: 0.9 }), 'revoque', { repite: 1 / 3.2, tinte: '#efeae0' }),
  zocalo: () => conFoto(new THREE.MeshStandardMaterial({ color: '#77706a', roughness: 0.9 }), 'revoque', { repite: 1 / 1.6, tinte: '#837b73' }),
  losa: () => conFoto(new THREE.MeshStandardMaterial({ color: '#8b8780', roughness: 0.95 }), 'hormigon', { repite: 1 / 2.4, tinte: '#a5a19a' }),
  madera: () => conFoto(new THREE.MeshStandardMaterial({ color: '#5a3c28', roughness: 0.6 }), 'madera', { repite: [1 / 1.2, 1 / 2.4], tinte: '#a07a62' }),
  metal: () => new THREE.MeshStandardMaterial({ color: '#3b3f43', roughness: 0.45, metalness: 0.6 }),
  reja: () => new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.5, metalness: 0.5 }),
  marco: () => new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.5 }),
  chapaBlanca: () => new THREE.MeshStandardMaterial({ color: '#c9ccca', roughness: 0.55 }),
  cortina: () => { const t = texPersiana(); t.repeat.set(1, 1 / 0.9); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }); },
  vidrio: () => new THREE.MeshStandardMaterial({ map: texInterior(false), roughness: 0.06, metalness: 0.25, envMapIntensity: 1.3 }),
  vidrioLuz: () => new THREE.MeshStandardMaterial({ map: texInterior(false), roughness: 0.06, metalness: 0.25, envMapIntensity: 1.3, emissiveMap: texInterior(true), emissive: '#ffffff', emissiveIntensity: 0 }),
};
/** La foto del revoque y la luz del cielo lavan la pintura: se compensa con algo más de saturación. */
function muroPintado(color: string) {
  const c = new THREE.Color(color), h = { h: 0, s: 0, l: 0 };
  c.getHSL(h, THREE.SRGBColorSpace);
  c.setHSL(h.h, Math.min(1, h.s * 1.5), h.l, THREE.SRGBColorSpace);
  return conFoto(new THREE.MeshStandardMaterial({ color: c, roughness: 0.94 }), 'revoque', { repite: 1 / 3.2, tinte: c });
}
const materialesFachada = new Map<string, THREE.MeshStandardMaterial>();
function materialDe(clave: string) {
  let m = materialesFachada.get(clave);
  if (!m) {
    m = clave.startsWith('muro:') ? muroPintado(clave.slice(5)) : comunes[clave]();
    m.name = `fachada-${clave}`;
    materialesFachada.set(clave, m);
  }
  return m;
}

interface Lote { n: number; ancho: number; pisos: number; color: string; rubro?: string; detalle?: Detalle; toldo?: string }

/**
 * Secuencia relevada en Street View, de Este (Balcarce) a Oeste (Senador Pérez).
 * `n` = numeración municipal, `ancho` = frente en metros (se ajusta al largo real de la cuadra).
 * Sin `rubro` el lote es una vivienda (planta baja con puerta y rejas).
 */
const CUADRA_900: Lote[] = [
  { n: 900, ancho: 14, pisos: 1, color: '#d9d2c4', rubro: 'ALMACÉN', detalle: 'marquesina' },
  { n: 912, ancho: 9, pisos: 0, color: '#d8cfc0', detalle: 'rejas' },
  { n: 918, ancho: 8, pisos: 0, color: '#c9b9a3', detalle: 'rejas' },
  { n: 926, ancho: 9, pisos: 1, color: '#e2ddd3', detalle: 'rejas' },
  { n: 934, ancho: 13, pisos: 1, color: '#f1eee8', detalle: 'columnas' },
  { n: 944, ancho: 9, pisos: 0, color: '#cfc6b8', detalle: 'rejas' },
  { n: 954, ancho: 9, pisos: 1, color: '#c7a98b', detalle: 'rejas' },
  { n: 962, ancho: 10, pisos: 1, color: '#b9b3aa', rubro: 'FARMACIA' },
  { n: 972, ancho: 10, pisos: 1, color: '#e6e1d6', detalle: 'rejas' },
  { n: 978, ancho: 8, pisos: 0, color: '#a89482', detalle: 'rejas' },
  { n: 986, ancho: 16, pisos: 1, color: '#e4dccb', detalle: 'historica' },
];
const CUADRA_1000: Lote[] = [
  { n: 1020, ancho: 14, pisos: 0, color: '#e0d3b8', detalle: 'arcos' },
  { n: 1030, ancho: 9, pisos: 1, color: '#cfc6b8', detalle: 'rejas' },
  { n: 1036, ancho: 12, pisos: 3, color: '#d7d9da', rubro: 'OFICINAS', detalle: 'balcones' },
  { n: 1042, ancho: 16, pisos: 1, color: '#3f6fa3', detalle: 'institucional' },
  { n: 1054, ancho: 9, pisos: 0, color: '#d8cfc0', detalle: 'rejas' },
  { n: 1062, ancho: 10, pisos: 1, color: '#b9b3aa', rubro: 'LIBRERÍA' },
  { n: 1076, ancho: 15, pisos: 0, color: '#8a6a52', rubro: 'RESTAURANTE', detalle: 'gastro', toldo: '#9c4f36' },
  { n: 1090, ancho: 10, pisos: 1, color: '#e2ddd3', detalle: 'rejas' },
  { n: 1098, ancho: 18, pisos: 0, color: '#c9c2b4', rubro: 'KIOSCO · DESPENSA' },
];

function generar(): Edificio[] {
  const r = aleatorio(2024);
  const lista: Edificio[] = [];
  // Solo vereda SUR: el borde norte es un balcón abierto sobre la barranca (sin edificios).
  const v = T.veredasTransversales;
  const tramos = tramosVereda('sur').map(([a, b]) => [a > -MEDIO_LARGO ? a + v : a, b < MEDIO_LARGO ? b - v : b] as [number, number]);
  let n = 0;
  for (const [a, b] of tramos) {
    const cuadra = a < 50 && b > 50 ? CUADRA_900 : a < -80 && b > -80 ? CUADRA_1000 : null;
    if (cuadra) {
      const k = (b - a) / cuadra.reduce((t, l) => t + l.ancho, 0);
      let x = b;
      for (const l of cuadra) {
        const ancho = l.ancho * k;
        // viviendas y casonas: planta baja alta + planta alta; el resto, planta baja + pisos
        lista.push({
          x: x - ancho / 2, ancho, pisos: l.pisos, alto: PB + l.pisos * PISO + PARAPETO, lado: 1, color: l.color,
          rubro: l.rubro ?? '', vivienda: !l.rubro, numero: l.n, detalle: l.detalle, toldo: l.toldo ?? null, semilla: 100 + n++,
        });
        x -= ancho;
      }
      continue;
    }
    let x = a;
    while (x < b - 3) {
      const ancho = Math.min(b - x, 7 + Math.floor(r() * 7));
      const pisos = Math.floor(r() * 3);
      lista.push({
        x: x + ancho / 2, ancho, pisos, alto: PB + pisos * PISO + PARAPETO, lado: 1,
        color: COLORES[Math.floor(r() * COLORES.length)], rubro: RUBROS[n % RUBROS.length],
        toldo: r() < 0.45 ? TOLDOS[Math.floor(r() * TOLDOS.length)] : null, semilla: 100 + n++,
      });
      x += ancho;
    }
  }
  return lista;
}

const MAT = {
  blanco: new THREE.MeshStandardMaterial({ color: '#f2efe9', roughness: 0.8 }),
  rojoMarquesina: new THREE.MeshStandardMaterial({ color: '#a3261f', roughness: 0.6 }),
  rejaAzul: new THREE.MeshStandardMaterial({ color: '#2a4f8f', roughness: 0.5, metalness: 0.5 }),
  reja: new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.5, metalness: 0.6 }),
  terracota: new THREE.MeshStandardMaterial({ color: '#a2543a', roughness: 0.85 }),
  madera: new THREE.MeshStandardMaterial({ color: '#6b4a33', roughness: 0.8 }),
  teja: conFoto(new THREE.MeshStandardMaterial({ color: '#8f4a34', roughness: 0.9 }), 'teja', { repite: [6, 0.6], tinte: '#ffffff' }),
};

/** Reja de frente: barrotes verticales con dos planchuelas. */
function Reja({ x0, x1, z, alto, m }: { x0: number; x1: number; z: number; alto: number; m: THREE.Material }) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.16));
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      o.position.set(x0 + ((x1 - x0) * i) / (n - 1), alto / 2, z);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [n, x0, x1, z, alto]);
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, n]} material={m} castShadow>
        <boxGeometry args={[0.025, alto, 0.025]} />
      </instancedMesh>
      {[0.12, alto - 0.12].map((y) => <Caja key={y} p={[(x0 + x1) / 2, y, z]} s={[x1 - x0, 0.04, 0.04]} m={m} sombra={false} />)}
    </group>
  );
}

/** Rasgos 3D de cada frente relevado (marquesina, columnas, rejas, balcones, cenefa…). */
function Rasgos({ e, hormigon }: { e: Edificio; hormigon: THREE.Material }) {
  const F = T.lineaFachada, x0 = e.x - e.ancho / 2, x1 = e.x + e.ancho / 2;
  const columnas = (m: THREE.Material, paso: number) => {
    const n = Math.max(2, Math.round((e.ancho - 1.6) / paso) + 1);
    const hCol = e.alto - 1.1;
    return (
      <>
        {Array.from({ length: n }, (_, i) => (
          <mesh key={i} position={[x0 + 0.8 + ((e.ancho - 1.6) * i) / (n - 1), hCol / 2, F - 0.42]} material={m} castShadow>
            <cylinderGeometry args={[0.24, 0.28, hCol, 14]} />
          </mesh>
        ))}
        <Caja p={[e.x, hCol + 0.3, F - 0.4]} s={[e.ancho - 0.3, 0.6, 0.85]} m={m} />
        <Caja p={[e.x, e.alto + 0.12, F - 0.3]} s={[e.ancho - 0.1, 0.24, 0.9]} m={m} />
      </>
    );
  };
  switch (e.detalle) {
    case 'marquesina':
      return (
        <>
          <Caja p={[e.x, 3.75, F - 0.85]} s={[e.ancho - 0.2, 0.45, 1.7]} m={MAT.rojoMarquesina} />
          <Caja p={[e.x, e.alto + 0.15, F + 0.1]} s={[e.ancho, 0.3, 0.5]} m={hormigon} />
        </>
      );
    case 'columnas':
      return <>{columnas(MAT.blanco, 2.6)}<Reja x0={x0 + 0.3} x1={x1 - 0.3} z={F - 0.9} alto={1.5} m={MAT.rejaAzul} /></>;
    case 'institucional':
      return (
        <>
          {columnas(MAT.blanco, 2.9)}
          <mesh position={[e.x, e.alto + 0.95, F - 0.3]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.9, 1]} material={MAT.blanco} castShadow>
            <cylinderGeometry args={[e.ancho * 0.36, e.ancho * 0.36, 0.9, 3]} />
          </mesh>
          <Caja p={[e.x, 0.2, F - 0.75]} s={[e.ancho * 0.5, 0.4, 1.3]} m={hormigon} />
        </>
      );
    case 'historica':
      return (
        <>
          <Reja x0={x0 + 0.2} x1={x1 - 0.2} z={F - 1.0} alto={1.9} m={MAT.reja} />
          {[x0 + 0.2, e.x, x1 - 0.2].map((x) => <Caja key={x} p={[x, 1.05, F - 1.0]} s={[0.35, 2.1, 0.35]} m={hormigon} />)}
          <Caja p={[e.x, 4.25, F - 0.25]} s={[e.ancho - 0.1, 0.22, 0.6]} m={MAT.blanco} />
          <Caja p={[e.x, e.alto + 0.12, F - 0.25]} s={[e.ancho, 0.3, 0.7]} m={MAT.blanco} />
          {/* Mirador de esquina con remate almenado */}
          <mesh position={[x0 + 1.9, (e.alto + 2.2) / 2, F + 0.3]} material={MAT.blanco} castShadow>
            <cylinderGeometry args={[1.7, 1.7, e.alto + 2.2, 16]} />
          </mesh>
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return <Caja key={i} p={[x0 + 1.9 + Math.cos(a) * 1.6, e.alto + 2.45, F + 0.3 + Math.sin(a) * 1.6]} s={[0.5, 0.5, 0.5]} m={MAT.blanco} />;
          })}
        </>
      );
    case 'arcos':
      return (
        <>
          <Caja p={[e.x, e.alto + 0.1, F - 0.25]} s={[e.ancho + 0.1, 0.18, 1.1]} m={MAT.teja} rot={[0.22, 0, 0]} />
          <Reja x0={x0 + 0.3} x1={x1 - 0.3} z={F - 0.8} alto={1.1} m={MAT.reja} />
        </>
      );
    case 'balcones':
      return (
        <>
          {Array.from({ length: e.pisos }, (_, p) => {
            const y = PB + p * PISO + 0.75;
            return (
              <group key={p}>
                <Caja p={[e.x, y, F - 0.55]} s={[e.ancho - 0.8, 0.14, 1.1]} m={hormigon} />
                <group position={[0, y + 0.07, 0]}><Reja x0={x0 + 0.45} x1={x1 - 0.45} z={F - 1.07} alto={1.0} m={MAT.reja} /></group>
              </group>
            );
          })}
        </>
      );
    case 'gastro':
      return (
        <>
          <Caja p={[e.x, e.alto - 0.45, F - 0.12]} s={[e.ancho - 0.1, 0.9, 0.3]} m={MAT.terracota} />
          {Array.from({ length: Math.floor(e.ancho / 0.5) }, (_, i) => (
            <Caja key={i} p={[x0 + 0.3 + i * 0.5, 3.3, F - 0.75]} s={[0.09, 0.09, 1.5]} m={MAT.madera} />
          ))}
          {[x0 + 0.3, x1 - 0.3].map((x) => <Caja key={x} p={[x, 1.65, F - 1.45]} s={[0.12, 3.3, 0.12]} m={MAT.madera} />)}
          <Caja p={[e.x, 3.3, F - 1.45]} s={[e.ancho - 0.6, 0.12, 0.12]} m={MAT.madera} />
        </>
      );
    default:
      return null;
  }
}

/** Frentes de la vereda sur: volumen por edificio, rasgos relevados, carteles, toldos y árboles de cazuela. */
export function Fachadas() {
  const horario = useEscena((s) => s.horario);
  const { edificios, mallas } = useMemo(() => {
    const edificios = generar(), obra = new Obra();
    edificios.forEach((e) => construir(obra, e));
    return { edificios, mallas: obra.mallas() };
  }, []);
  useEffect(() => {
    materialDe('vidrioLuz').emissiveIntensity = horario === 'noche' ? 1.1 : horario === 'tarde' ? 0.7 : horario === 'dorada' ? 0.15 : 0;
  }, [horario]);
  const m = useMat();
  const F = T.lineaFachada;
  return (
    <group name="fachadas">
      {mallas.map(({ clave, geo }) => <mesh key={clave} geometry={geo} material={materialDe(clave)} castShadow receiveShadow />)}
      {edificios.map((e, i) => (
        <group key={i}>
          <Rasgos e={e} hormigon={m.hormigon} />
          {!e.vivienda && (
            <>
              <Caja p={[e.x, 3.55, F - 0.07]} s={[e.ancho - 0.7, 0.72, 0.12]} m={m.aceroOscuro} />
              <Cartel texto={e.numero ? `${e.rubro} · ${e.numero}` : e.rubro} ancho={Math.min(e.ancho - 0.9, 7)} alto={0.62} position={[e.x, 3.55, F - 0.135]} rotation={[0, Math.PI, 0]} fondo={LETREROS[e.semilla % LETREROS.length]} color="#f6f1e8" />
            </>
          )}
          {e.vivienda && e.numero && <Cartel texto={String(e.numero)} ancho={0.5} alto={0.25} position={[e.x + 1.2, 2.1, F - 0.012]} rotation={[0, Math.PI, 0]} fondo="#20324a" />}
          {e.toldo && (
            <mesh position={[e.x, 3.05, F - 0.62]} rotation={[-0.32, 0, 0]} castShadow>
              <boxGeometry args={[e.ancho - 1.2, 0.05, 1.3]} />
              <meshStandardMaterial color={e.toldo} roughness={0.9} />
            </mesh>
          )}
        </group>
      ))}
      {/* Árboles en cazuelas frente a las viviendas (912–954 y cuadra del 1000) */}
      {edificios.filter((e) => e.numero && e.detalle === 'rejas').map((e, i) => (
        <Arbol key={e.numero} position={[e.x + 1.2, T.alturaCordon, T.medioAnchoCalzada + 0.75]} tipo="verde" escala={0.62 + (i % 3) * 0.06} semilla={40 + i} cazuela />
      ))}
    </group>
  );
}
