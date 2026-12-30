import * as THREE from 'three';
import { createContext, useContext } from 'react';
import { propuestaConfig } from '../../config/propuestaConfig';
import type { Horario } from '../../store/useEscena';
import {
  texAsfalto, texHormigon, texPinturaVial, texHormigonPeinado, texLadrilloVisto, texMadera, texPanelSolar, texPiedraBola, texPodotactil, texVeredaNueva, texVeredaVieja,
} from './texturas';
import { conFoto } from './fotos';
import { momentoDe, segunMomento } from './momento';
import { materialCorteza, materialFollaje } from './arboles';

/**
 * Cada "grupo" (común / estado actual / propuesta) tiene su propio set de materiales.
 * Así el comparador puede recortar (clipping) cada estado por separado sin afectar al otro.
 */
export type Grupo = 'comun' | 'actual' | 'propuesta';

const P = propuestaConfig.paletaCampana;
const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

let texCache: ReturnType<typeof crearTexturas> | null = null;
function crearTexturas() {
  return {
    asfalto: texAsfalto(),
    asfaltoBus: texAsfalto(true),
    hormigon: texHormigon(),
    hormigonOscuro: texHormigon(120),
    hormigonPeinado: texHormigonPeinado(),
    piedraBola: texPiedraBola(),
    ladrilloVisto: texLadrilloVisto(),
    veredaVieja: texVeredaVieja(),
    veredaNueva: texVeredaNueva(),
    podoGuia: texPodotactil('guia'),
    podoAlerta: texPodotactil('alerta'),
    panelSolar: texPanelSolar(),
    madera: texMadera(),
    pintura: texPinturaVial(),
  };
}
const tex = () => (texCache ??= crearTexturas());

/** Haz de las farolas: más denso junto a la lámpara y desvanecido en el borde y hacia el suelo (sin contorno de triángulo). */
export function hazDeLuz(color: string) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, visible: false });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHazN, vHazP; varying float vHazY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHazN = normalMatrix * normal; vHazP = mvPosition.xyz; vHazY = uv.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHazN, vHazP; varying float vHazY;')
      .replace('#include <opaque_fragment>', 'float cara = abs(dot(normalize(vHazN), normalize(vHazP)));\ndiffuseColor.a *= cara * cara * vHazY * vHazY;\n#include <opaque_fragment>');
  };
  return m;
}

function crearSet() {
  const t = tex();
  // `repite` = metros por unidad de UV de cada pieza ÷ lado real de la foto (ver public/tex/LICENCIAS.md).
  return {
    asfalto: conFoto(std({ ...t.asfalto, roughness: 0.95, bumpScale: 2.6, color: '#ffffff' }), 'asfalto', { repite: 1 }),
    // polygonOffset: el carril va apenas 3 mm sobre la calzada y a veces la calzada lo tapaba (z-fighting).
    asfaltoBus: conFoto(std({ ...t.asfaltoBus, roughness: 0.95, bumpScale: 2.0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'asfalto', { repite: 1, tinte: new THREE.Color(3.4, 0.72, 0.55) }),
    hormigon: conFoto(std({ ...t.hormigon, roughness: 0.88, bumpScale: 1.6 }), 'hormigon', { repite: 1 / 2.4 }),
    hormigonOscuro: conFoto(std({ ...t.hormigonOscuro, roughness: 0.92, bumpScale: 1.6 }), 'hormigon', { repite: 4 / 2.4, tinte: '#b3b1ad' }),
    veredaVieja: conFoto(std({ ...t.veredaVieja, roughness: 0.95, bumpScale: 3.2 }), 'vereda-vieja', { repite: 1.2 / 2.4 }),
    veredaNueva: conFoto(std({ ...t.veredaNueva, roughness: 0.75, bumpScale: 2.4 }), 'vereda-nueva', { repite: 1.2 / 1.8 }),
    podoGuia: std({ ...t.podoGuia, roughness: 0.6, bumpScale: 3 }),
    podoAlerta: std({ ...t.podoAlerta, roughness: 0.6, bumpScale: 3 }),
    pinturaBlanca: std({ map: t.pintura.map, color: '#e9e7df', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    pinturaAmarilla: std({ map: t.pintura.map, color: '#e8b10c', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    pinturaGastada: std({ map: t.pintura.map, color: '#a9a69c', roughness: 0.9, transparent: true, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }),
    acero: std({ color: '#a7aeb5', metalness: 0.9, roughness: 0.32 }),
    aceroOscuro: std({ color: '#2d3238', metalness: 0.8, roughness: 0.4 }),
    aceroOxidado: std({ color: '#6e5444', metalness: 0.5, roughness: 0.8 }),
    aceroPintado: std({ color: '#1e1f21', metalness: 0.4, roughness: 0.45 }),
    acento: std({ color: P.secundario, metalness: 0.2, roughness: 0.5 }),
    vidrio: new THREE.MeshPhysicalMaterial({
      color: '#d8eef0', metalness: 0, roughness: 0.04, transparent: true, opacity: 0.22, envMapIntensity: 1.6,
      clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, depthWrite: false,
    }),
    vidrioOscuro: std({ color: '#1a2228', metalness: 0.6, roughness: 0.08, envMapIntensity: 1.4 }),
    panelSolar: std({ ...t.panelSolar, metalness: 0.55, roughness: 0.22, envMapIntensity: 1.3 }),
    madera: conFoto(std({ ...t.madera, roughness: 0.65 }), 'madera', { repite: 1 / 1.2 }),
    // Parada: colores tomados de las referencias (fotos del refugio y PARADA 3D.skp).
    paradaMetal: std({ color: '#1e1f21', metalness: 0.55, roughness: 0.5 }),
    paradaMadera: conFoto(std({ ...t.madera, color: new THREE.Color(1.35, 1.12, 0.85), roughness: 0.6 }), 'madera', { repite: 1 / 1.2, tinte: '#ffffff' }),
    paradaVidrio: new THREE.MeshPhysicalMaterial({
      color: '#b9d3d6', metalness: 0, roughness: 0.02, transparent: true, opacity: 0.12, envMapIntensity: 1.1,
      clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, depthWrite: false,
    }),
    goma: std({ color: '#151617', roughness: 0.9 }),
    llanta: std({ color: '#b7bcc1', metalness: 0.85, roughness: 0.35 }),
    ledCalido: std({ color: '#fff1d6', emissive: '#ffd59a', emissiveIntensity: 2.5, roughness: 0.4 }),
    ledSodio: std({ color: '#5a4a35', emissive: '#ff9a3c', emissiveIntensity: 0.8, roughness: 0.6 }),
    ledVerde: std({ color: '#103010', emissive: '#4dff7a', emissiveIntensity: 2, roughness: 0.5 }),
    ledAlertaAzul: std({ color: '#0b1f40', emissive: '#2f7bff', emissiveIntensity: 3, roughness: 0.3 }),
    botonSOS: std({ color: '#5a0d0f', emissive: P.alerta, emissiveIntensity: 2.2, roughness: 0.35 }),
    ledCeleste: std({ color: '#d9f1ff', emissive: '#4fc3ff', emissiveIntensity: 1.5, roughness: 0.4 }),
    /** Cono de luz de luminarias y faros: solo visible en Modo Noche. */
    conoLuz: hazDeLuz('#ffdfae'),
    faroBus: std({ color: '#d4dade', metalness: 0.3, roughness: 0.12, emissive: '#fff4d0', emissiveIntensity: 1.5 }),
    stopBus: std({ color: '#400', emissive: '#ff2a1a', emissiveIntensity: 1.2 }),
    plasticoGris: std({ color: '#5d646b', roughness: 0.55 }),
    figura: std({ color: '#e7e4dd', roughness: 0.85 }),
    tronco: materialCorteza(),
    follaje: materialFollaje('verde'),
    follajeOscuro: materialFollaje('oscuro'),
    follajeLapacho: materialFollaje('lapacho'),
    follajeSeco: materialFollaje('seco'),
    tierra: std({ color: '#4a3a2c', roughness: 1 }),
    carroceriaBlanca: std({ color: '#eef0f2', metalness: 0.3, roughness: 0.35 }),
    pinturas: ['#8c1d24', '#d8d8d4', '#1f2a36', '#6b7378', '#244a7a', '#2c2c2e'].map((c) =>
      std({ color: c, metalness: 0.55, roughness: 0.32 }),
    ),
  };
}
export type SetMateriales = ReturnType<typeof crearSet>;

const COLOR_TECNICO: Record<Grupo, string> = { comun: '#7f93ad', actual: '#ff8a3d', propuesta: '#00e5ff' };
const sets = new Map<Grupo, SetMateriales>();
const tecnicos = new Map<Grupo, THREE.MeshBasicMaterial>();

export function materiales(g: Grupo): SetMateriales {
  let s = sets.get(g);
  if (!s) {
    s = crearSet();
    // nombre = clave del set (sirve para reconocer cada material al renderizar la escena en Blender)
    for (const [k, v] of Object.entries(s)) (Array.isArray(v) ? v : [v]).forEach((m: THREE.Material, i: number) => { m.name ||= Array.isArray(v) ? `${k}-${i}` : k; });
    sets.set(g, s);
    aplicarHorarioSet(s, horarioActual);
  }
  return s;
}

export function materialTecnico(g: Grupo): THREE.MeshBasicMaterial {
  let m = tecnicos.get(g);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: COLOR_TECNICO[g], wireframe: true, transparent: true, opacity: g === 'comun' ? 0.35 : 0.9 });
    tecnicos.set(g, m);
  }
  return m;
}

function todos(s: SetMateriales): THREE.Material[] {
  return Object.values(s).flatMap((v) => (Array.isArray(v) ? v : [v])) as THREE.Material[];
}

/** Aplica (o quita) planos de recorte a todo un grupo. */
export function aplicarClipping(g: Exclude<Grupo, 'comun'>, planos: THREE.Plane[] | null) {
  const lista = [...todos(materiales(g)), materialTecnico(g), ...extras(g)];
  for (const m of lista) {
    const antes = m.clippingPlanes?.length ?? 0;
    m.clippingPlanes = planos;
    if (antes !== (planos?.length ?? 0)) m.needsUpdate = true;
  }
}

/** Materiales creados fuera del set (ej. pantallas) que también deben recortarse. */
const extrasPorGrupo = new Map<Grupo, Set<THREE.Material>>();
export function registrarExtra(g: Grupo, m: THREE.Material) {
  if (!extrasPorGrupo.has(g)) extrasPorGrupo.set(g, new Set());
  extrasPorGrupo.get(g)!.add(m);
}
export function desregistrarExtra(g: Grupo, m: THREE.Material) {
  extrasPorGrupo.get(g)?.delete(m);
}
const extras = (g: Grupo) => [...(extrasPorGrupo.get(g) ?? [])];

/** Elige (o mezcla) el valor que corresponde al momento del día. */
export type SegunHora = (dia: number, dorada: number, tarde: number, noche: number) => number;
let horarioActual: Horario = propuestaConfig.escena.horarioInicial;
let momentoActual = momentoDe(horarioActual);
function aplicarHorarioSet(s: SetMateriales, h: Horario) {
  const v: SegunHora = (...n) => segunMomento(momentoActual, ...n);
  s.ledCalido.emissiveIntensity = v(2.2, 3.6, 6, 9);
  s.ledSodio.emissiveIntensity = v(0.5, 1.2, 2.2, 6);
  s.faroBus.emissiveIntensity = v(0.25, 1.2, 4, 9); // de día las ópticas casi no brillan
  s.stopBus.emissiveIntensity = v(0.35, 1.0, 2.4, 5);
  s.ledAlertaAzul.emissiveIntensity = v(3, 3.6, 5, 7);
  s.ledCeleste.emissiveIntensity = v(1.5, 2.2, 4, 7);
  s.ledVerde.emissiveIntensity = v(2, 2, 3, 4);
  s.conoLuz.visible = h === 'noche';
}
const oyentesHorario = new Set<(v: SegunHora) => void>();
/** Materiales fuera del set (ópticas de vehículos, etc.) que cambian con el horario. */
export function escucharHorario(cb: (v: SegunHora) => void) {
  oyentesHorario.add(cb);
  cb((...n) => segunMomento(momentoActual, ...n));
  return () => { oyentesHorario.delete(cb); };
}
export function aplicarHorario(h: Horario, momento = momentoDe(h)) {
  horarioActual = h;
  momentoActual = momento;
  sets.forEach((s) => aplicarHorarioSet(s, h));
  oyentesHorario.forEach((cb) => cb((...n) => segunMomento(momento, ...n)));
}

/** Contexto React: los componentes toman los materiales de su grupo. */
export const GrupoContext = createContext<Grupo>('comun');
export const useGrupo = () => useContext(GrupoContext);
export const useMat = () => materiales(useContext(GrupoContext));
