import * as THREE from 'three';

/**
 * Fusión de mallas para los lentes.
 *
 * La escena se arma con más de mil piezas sueltas (cómodo para modelar, comparar y prender módulos), pero cada pieza es
 * una llamada de dibujo y en un visor se dibuja dos veces, una por ojo. Acá las piezas se unen por material en pocas
 * mallas; las originales quedan montadas y ocultas, así al salir de la sesión todo vuelve a como estaba.
 *
 *  - Lo quieto se une en coordenadas de mundo, partido en tramos de la avenida para que no se dibuje lo que queda atrás.
 *  - Lo que se mueve (`userData.movil`) se une dentro de su propio grupo y sigue moviéndose con él.
 *  - Los vehículos estacionados (`userData.vehiculo`) van aparte para poder ocultarlos.
 */

type Estandar = THREE.MeshStandardMaterial;
interface Pieza { geo: THREE.BufferGeometry; inicio: number; cuenta: number; mat: THREE.Material; mw: THREE.Matrix4; sombra: boolean; orden: number; tinte?: THREE.Color }

/** Largo (m) de los tramos en que se parte lo quieto y triángulos a partir de los que conviene partir. */
const TRAMO = 60, MIN_TRIANGULOS = 5000;
const MAPAS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'emissiveMap', 'lightMap', 'displacementMap'] as const;
const sinParche = THREE.Material.prototype.onBeforeCompile;

const mapasDe = (m: Estandar) => MAPAS.flatMap((k) => (m[k] ? [[k, m[k]] as const] : []));
const transformacion = (t: THREE.Texture) => [t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.rotation, t.center.x, t.center.y].join();

/** ¿El material es fijo (no brilla ni tiene un shader propio)? Solo esos se pueden reemplazar por uno equivalente. */
function esFijo(m: THREE.Material): m is Estandar {
  if (!(m instanceof THREE.MeshStandardMaterial) || m.onBeforeCompile !== sinParche || m.userData.cambia) return false;
  if (m.transparent || !m.visible || m.wireframe || m.clippingPlanes?.length || m.emissiveMap || m.displacementMap) return false;
  if (m.emissive.getHex() !== 0) return false;
  const mapas = mapasDe(m);
  return mapas.every(([, t]) => t.channel === 0 && transformacion(t) === transformacion(mapas[0][1]));
}

/** Aspereza equivalente de una pintura con barniz: el visor no paga la segunda capa de brillo. */
const aspereza = (m: Estandar) => (m instanceof THREE.MeshPhysicalMaterial && m.clearcoat > 0.3 ? Math.min(m.roughness, 0.24) : m.roughness);

function claveFija(m: Estandar) {
  const comun = [m.side, m.alphaTest, m.polygonOffset ? `${m.polygonOffsetFactor},${m.polygonOffsetUnits}` : '', m.envMapIntensity, m.flatShading, m.depthWrite].join('|');
  const mapas = mapasDe(m).map(([k, t]) => `${k}:${t.source.uuid},${t.wrapS},${t.wrapT},${t.flipY}`).join(';');
  if (!mapas) return `liso|${comun}`;
  return `foto|${comun}|${mapas}|${m.normalScale.x},${m.normalScale.y}|${m.bumpScale}|${aspereza(m)}|${m.metalness}`;
}

/** Material único para todo lo liso: color, aspereza y metal viajan en cada vértice. */
function materialLiso(m: Estandar) {
  const n = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 1, side: m.side, alphaTest: m.alphaTest, envMapIntensity: m.envMapIntensity, flatShading: m.flatShading,
    polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, depthWrite: m.depthWrite,
  });
  n.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 superficie;\nvarying vec2 vSuperficie;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuperficie = superficie;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSuperficie;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSuperficie.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSuperficie.y;');
  };
  n.customProgramCacheKey = () => 'fusion-liso';
  return n;
}

/** Copia de un material con fotos, con el color en los vértices y la repetición ya aplicada a las UV. */
function materialFoto(m: Estandar) {
  const n = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: aspereza(m), metalness: m.metalness, side: m.side, alphaTest: m.alphaTest, envMapIntensity: m.envMapIntensity, flatShading: m.flatShading,
    polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, depthWrite: m.depthWrite, bumpScale: m.bumpScale,
  });
  n.normalScale.copy(m.normalScale);
  for (const [k, t] of mapasDe(m)) {
    // clone() comparte la imagen: no ocupa más memoria de video.
    const c = t.clone();
    c.repeat.set(1, 1); c.offset.set(0, 0); c.rotation = 0; c.center.set(0, 0);
    n[k] = c;
  }
  return n;
}

const p = new THREE.Vector3(), nm = new THREE.Matrix3(), uv = new THREE.Vector2(), col = new THREE.Color();

/** Escribe todas las piezas en una sola geometría indexada, transformadas por su matriz. */
function unir(piezas: Pieza[], modo: 'liso' | 'foto' | 'propio'): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const q of piezas) { nv += q.geo.attributes.position.count; ni += q.cuenta; }
  const conUv = modo !== 'liso', conColor = modo !== 'propio' || (piezas[0].mat as Estandar).vertexColors;
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
  const U = conUv ? new Float32Array(nv * 2) : null, C = conColor ? new Float32Array(nv * 3) : null, S = modo === 'liso' ? new Float32Array(nv * 2) : null;
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v0 = 0, i0 = 0;
  for (const { geo, inicio, cuenta, mat, mw, tinte } of piezas) {
    const a = geo.attributes, pos = a.position, nor = a.normal, uvs = a.uv, cs = a.color;
    const m = mat as Estandar;
    nm.getNormalMatrix(mw);
    let mapa: THREE.Matrix3 | null = null;
    if (modo === 'foto') {
      const t = mapasDe(m)[0][1];
      t.updateMatrix();
      mapa = t.matrix;
    }
    const asp = S ? aspereza(m) : 0;
    for (let i = 0; i < pos.count; i++) {
      const k = v0 + i;
      p.fromBufferAttribute(pos, i).applyMatrix4(mw).toArray(P, k * 3);
      if (nor) p.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().toArray(N, k * 3);
      if (U && uvs) {
        uv.set(uvs.getX(i), uvs.getY(i));
        if (mapa) uv.applyMatrix3(mapa);
        uv.toArray(U, k * 2);
      }
      if (C) {
        if (modo === 'propio') col.set(1, 1, 1);
        else col.copy(m.color);
        if (cs && m.vertexColors) { col.r *= cs.getX(i); col.g *= cs.getY(i); col.b *= cs.getZ(i); }
        if (tinte) col.multiply(tinte);
        col.toArray(C, k * 3);
      }
      if (S) { S[k * 2] = asp; S[k * 2 + 1] = m.metalness; }
    }
    const idx = geo.index, espejo = mw.determinant() < 0;
    for (let i = 0; i < cuenta; i += 3) {
      const t = (j: number) => v0 + (idx ? idx.getX(inicio + i + j) : inicio + i + j);
      I[i0++] = t(0);
      I[i0++] = t(espejo ? 2 : 1);
      I[i0++] = t(espejo ? 1 : 2);
    }
    v0 += pos.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (U) g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  if (S) g.setAttribute('superficie', new THREE.BufferAttribute(S, 2));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  return g;
}

const LADO_ATLAS = 2048, MARGEN = 4;

/**
 * Junta los carteles con texto (nombres de calles, numeración, comercios) en una sola lámina, así salen en una llamada
 * de dibujo en lugar de una por cartel. Devuelve las piezas con las UV corridas; lo que no entra queda como estaba.
 */
function laminaCarteles(piezas: Pieza[]): Pieza[] {
  const esCartel = (m: THREE.Material) => !!m.userData.cartel && (m as Estandar).map?.image instanceof HTMLCanvasElement;
  const mats = [...new Set(piezas.filter((q) => esCartel(q.mat)).map((q) => q.mat as Estandar))];
  if (mats.length < 2) return piezas;
  mats.sort((a, b) => (b.map!.image as HTMLCanvasElement).height - (a.map!.image as HTMLCanvasElement).height);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = LADO_ATLAS;
  const ctx = lienzo.getContext('2d')!;
  const lugar = new Map<THREE.Material, [x: number, y: number, w: number, h: number]>();
  let x = 0, y = 0, fila = 0;
  for (const m of mats) {
    const c = m.map!.image as HTMLCanvasElement, w = c.width + 2 * MARGEN, h = c.height + 2 * MARGEN;
    if (w > LADO_ATLAS) continue;
    if (x + w > LADO_ATLAS) { x = 0; y += fila; fila = 0; }
    if (y + h > LADO_ATLAS) break;
    ctx.drawImage(c, x, y, w, h); // el borde estirado evita que se cuele el cartel de al lado
    ctx.drawImage(c, x + MARGEN, y + MARGEN);
    lugar.set(m, [x + MARGEN, y + MARGEN, c.width, c.height]);
    x += w;
    fila = Math.max(fila, h);
  }
  const mapa = mats[0].map!.clone();
  mapa.source = new THREE.TextureSource(lienzo);
  mapa.needsUpdate = true;
  const unico = mats[0].clone();
  unico.map = unico.emissiveMap = mapa;
  unico.userData = { lamina: true };
  return piezas.map((q) => {
    const l = lugar.get(q.mat);
    if (!l) return q;
    const geo = q.geo.clone(), u = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < u.count; i++) u.setXY(i, (l[0] + u.getX(i) * l[2]) / LADO_ATLAS, 1 - (l[1] + (1 - u.getY(i)) * l[3]) / LADO_ATLAS);
    return { ...q, geo, mat: unico };
  });
}

export interface Fusion {
  /** Muestra las mallas unidas (true) o las piezas originales (false). */
  activar: (v: boolean) => void;
  /** Oculta o muestra los vehículos estacionados. */
  verEstacionados: (v: boolean) => void;
  deshacer: () => void;
  mallas: number;
  piezas: number;
}

/** Une todo lo que cuelga de `raices` (cada raíz conserva su visibilidad: las mallas unidas cuelgan de ella). */
export function fusionar(raices: THREE.Object3D[]): Fusion {
  const originales: { o: THREE.Mesh; capas: number; auto: boolean }[] = [];
  const nuevos: THREE.Group[] = [], estacionados: THREE.Group[] = [];
  const geometrias: THREE.BufferGeometry[] = [], materiales = new Map<string, THREE.Material>();
  const inst = new THREE.Matrix4();
  let mallas = 0;

  const destino = (padre: THREE.Object3D, lista?: THREE.Group[]) => {
    const g = new THREE.Group();
    g.name = 'fusion';
    g.visible = false;
    nuevos.push(g);
    lista?.push(g);
    padre.add(g);
    return g;
  };

  const volcar = (piezas: Pieza[], grupo: THREE.Group, fijo: boolean) => {
    const cubos = new Map<string, Pieza[]>();
    for (const q of piezas) {
      const k = `${esFijo(q.mat) ? claveFija(q.mat) : q.mat.uuid}#${fijo && q.sombra}#${q.orden}`;
      const lista = cubos.get(k);
      if (lista) lista.push(q); else cubos.set(k, [q]);
    }
    for (const [k, lista] of cubos) {
      const clave = k.slice(0, k.indexOf('#'));
      const modo = clave.startsWith('liso|') ? 'liso' : clave.startsWith('foto|') ? 'foto' : 'propio';
      let mat: THREE.Material = lista[0].mat;
      if (mat.userData.lamina) materiales.set(mat.uuid, mat);
      if (modo !== 'propio') {
        mat = materiales.get(clave) ?? (modo === 'liso' ? materialLiso(mat as Estandar) : materialFoto(mat as Estandar));
        materiales.set(clave, mat);
      }
      const tramos = new Map<number, Pieza[]>();
      const total = lista.reduce((t, q) => t + q.cuenta / 3, 0);
      for (const q of lista) {
        let n = 0;
        if (fijo && total > MIN_TRIANGULOS) {
          if (!q.geo.boundingSphere) q.geo.computeBoundingSphere();
          n = Math.floor(p.copy(q.geo.boundingSphere!.center).applyMatrix4(q.mw).x / TRAMO);
        }
        const t = tramos.get(n);
        if (t) t.push(q); else tramos.set(n, [q]);
      }
      for (const t of tramos.values()) {
        const geo = unir(t, modo);
        geometrias.push(geo);
        const malla = new THREE.Mesh(geo, mat);
        malla.castShadow = fijo && lista[0].sombra;
        malla.receiveShadow = fijo; // el mapa de sombras queda fijo: sobre algo que se mueve se vería corrido
        malla.renderOrder = lista[0].orden;
        malla.matrixAutoUpdate = false;
        malla.raycast = () => {};
        grupo.add(malla);
        mallas++;
      }
    }
  };

  const juntar = (raiz: THREE.Object3D) => {
    const aMundo = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
    const fijo = raiz.userData.fusion !== undefined;
    const quietas: Pieza[] = [], autos: Pieza[] = [];
    const moviles: THREE.Object3D[] = [];
    const recorrer = (o: THREE.Object3D, salida: Pieza[]) => {
      if (o !== raiz) {
        if (o.userData.movil) { moviles.push(o); return; }
        if (o.userData.vehiculo) salida = autos;
        else if (!o.visible) return;
      }
      const m = o as THREE.Mesh;
      // Los textos (troika) usan un shader propio por letra: quedan como están.
      if (m.isMesh && !('text' in o) && !(o as THREE.SkinnedMesh).isSkinnedMesh && m.geometry.attributes.position) {
        const mw = new THREE.Matrix4().multiplyMatrices(aMundo, m.matrixWorld);
        const geo = m.geometry, total = geo.index?.count ?? geo.attributes.position.count;
        const partes = Array.isArray(m.material)
          ? geo.groups.map((g) => ({ mat: (m.material as THREE.Material[])[g.materialIndex ?? 0], inicio: g.start, cuenta: Math.min(g.count, total - g.start) }))
          : [{ mat: m.material, inicio: 0, cuenta: total }];
        const im = o as THREE.InstancedMesh;
        for (const parte of partes) {
          if (!parte.mat || parte.cuenta <= 0) continue;
          const base = { ...parte, geo, sombra: m.castShadow, orden: m.renderOrder };
          if (im.isInstancedMesh) {
            for (let i = 0; i < im.count; i++) {
              im.getMatrixAt(i, inst);
              const tinte = im.instanceColor ? new THREE.Color() : undefined;
              if (tinte) im.getColorAt(i, tinte);
              salida.push({ ...base, mw: new THREE.Matrix4().multiplyMatrices(mw, inst), tinte });
            }
          } else salida.push({ ...base, mw });
        }
        originales.push({ o: m, capas: m.layers.mask, auto: m.matrixAutoUpdate });
      }
      for (const h of o.children) recorrer(h, salida);
    };
    recorrer(raiz, quietas);
    if (quietas.length) volcar(fijo ? laminaCarteles(quietas) : quietas, destino(raiz), fijo);
    if (autos.length) volcar(autos, destino(raiz, estacionados), true);
    // Un móvil es su propia raíz: sus piezas se unen en sus coordenadas locales. No proyecta sombra real
    // (el mapa de sombras queda fijo durante la sesión); los vehículos ya tienen su sombra de contacto.
    moviles.forEach(juntar);
  };

  for (const r of raices) { r.updateMatrixWorld(true); juntar(r); }

  let verAutos = true, activa = false;
  const aplicar = () => {
    for (const g of nuevos) g.visible = activa && (verAutos || !estacionados.includes(g));
  };
  return {
    mallas,
    piezas: originales.length,
    activar(v) {
      activa = v;
      for (const { o, capas, auto } of originales) {
        o.layers.mask = v ? 0 : capas;
        o.matrixAutoUpdate = v ? false : auto;
      }
      aplicar();
    },
    verEstacionados(v) { verAutos = v; aplicar(); },
    deshacer() {
      this.activar(false);
      for (const g of nuevos) g.removeFromParent();
      geometrias.forEach((g) => g.dispose());
      materiales.forEach((m) => {
        for (const [, t] of mapasDe(m as Estandar)) t.dispose();
        m.dispose();
      });
    },
  };
}
