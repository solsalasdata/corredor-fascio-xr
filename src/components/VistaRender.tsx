import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { esTelefono } from '../three/util/dispositivo';
import { haciaToma, toma360, TOMAS_360, type Toma360 } from '../config/tomas360';
import './vistaRender.css';

/**
 * Vista fotorrealista: imágenes renderizadas con trazado de rayos (Blender Cycles, `scripts/render/`).
 * Seis fotos 360° encadenadas: cada una tiene marcas para pasar a las vecinas y una versión de día y otra de noche.
 * Se miran arrastrando, moviendo el celular (giroscopio) o dentro de los anteojos (WebXR VR), donde las marcas se
 * eligen apuntando. Pesan como una foto: funcionan en cualquier celular. La de la parada tiene además una versión
 * estéreo (una imagen por ojo, de más resolución), que se baja solo en los anteojos y da profundidad real.
 */

const BASE = import.meta.env.BASE_URL + 'render/';
const OJOS = [BASE + 'parada-360-izq.webp', BASE + 'parada-360-der.webp'];
const FOTOS = [
  { id: 'anden', titulo: 'Andén', src: BASE + 'render-anden.webp' },
  { id: 'calle', titulo: 'Desde la calle', src: BASE + 'render-parada.webp' },
];
const archivo = (id: string, noche: boolean) => `${BASE}360-${id}${noche ? '-noche' : ''}.webp`;

/** Orientación del dispositivo → cuaternión de cámara (mismo cálculo que el antiguo DeviceOrientationControls de three). */
const zee = new THREE.Vector3(0, 0, 1);
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const euler = new THREE.Euler();
function orientar(q: THREE.Quaternion, alpha: number, beta: number, gamma: number, orient: number) {
  euler.set(beta, alpha, -gamma, 'YXZ');
  q.setFromEuler(euler);
  q.multiply(q1);
  q.multiply(q0.setFromAxisAngle(zee, -orient));
}

/** El panorama siempre se ve ampliado (tiene menos píxeles por grado que la pantalla): los mipmaps solo costaban memoria y tiempo. */
function nitida<T extends THREE.Texture>(t: T) {
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}
const cargador = new THREE.TextureLoader();
const textura = async (url: string) => nitida(await cargador.loadAsync(url));

/** Decodifica la foto fuera del hilo principal: las dos de 6144 px trababan la página varios segundos. */
async function texturaEnSegundoPlano(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' }));
  t.flipY = false; // ya viene dada vuelta
  t.needsUpdate = true;
  return nitida(t);
}

/** Funde la foto de día con la de noche (`hora` 0–1) y la entrada de una toma nueva (`alfa`). */
const materialFoto = () => new THREE.ShaderMaterial({
  uniforms: { dia: { value: null }, noche: { value: null }, hora: { value: 0 }, alfa: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D dia, noche; uniform float hora, alfa; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(dia, vUv).rgb;
      if (hora > 0.) {
        float medio = hora * (1. - hora) * 4.;            // el atardecer entibia la mezcla
        c = mix(c * mix(vec3(1.), vec3(1.05, .8, .62), medio), texture2D(noche, vUv).rgb, smoothstep(.15, 1., hora));
      }
      gl_FragColor = vec4(c, alfa);
      #include <colorspace_fragment>
    }`,
  transparent: true, depthTest: false, depthWrite: false,
});

/** Marca flotante para los anteojos (fuera de ellos son botones de la página). */
function marcaXR(texto: string) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d')!;
  x.strokeStyle = x.fillStyle = '#fff';
  x.lineWidth = 12;
  x.beginPath(); x.arc(256, 78, 56, 0, 7); x.stroke();
  x.beginPath(); x.arc(256, 78, 28, 0, 7); x.fill();
  x.font = '600 50px Outfit, system-ui, sans-serif'; x.textAlign = 'center';
  const w = x.measureText(texto).width + 56;
  x.fillStyle = 'rgba(10,20,36,.82)'; x.beginPath(); x.roundRect(256 - w / 2, 158, w, 82, 41); x.fill();
  x.fillStyle = '#fff'; x.fillText(texto, 256, 216);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.renderOrder = 5;
  return s;
}

type Mando = {
  ir: (t: Toma360, mirar: boolean) => void;
  hora: (h: number) => void;
  activarGiro: () => void;
  entrarVR: () => void;
};

function Panorama({ toma, hora, onToma, onNocheLista }: { toma: Toma360; hora: number; onToma: (id: string) => void; onNocheLista: (lista: boolean) => void }) {
  const lienzo = useRef<HTMLDivElement>(null);
  const marcas = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<'cargando' | 'lista' | 'error'>('cargando');
  const [giro, setGiro] = useState<'no' | 'disponible' | 'activo'>(() => ('DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches ? 'disponible' : 'no'));
  const [vr, setVr] = useState(false);
  const mando = useRef<Mando | null>(null);
  // Al pasar por una marca se conserva hacia dónde se miraba; desde el menú se usa la mirada propia de la toma.
  const porMarca = useRef(false);
  const avisos = useRef({ onToma, onNocheLista });
  useEffect(() => { avisos.current = { onToma, onNocheLista }; });

  useEffect(() => {
    const cont = lienzo.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(cont.clientWidth, cont.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    cont.prepend(renderer.domElement);
    const escena = new THREE.Scene();
    const camara = new THREE.PerspectiveCamera(72, cont.clientWidth / cont.clientHeight, 0.1, 200);
    // El centro de la foto es el Norte (−Z), igual que en el modelo 3D: así las marcas usan sus mismas coordenadas.
    const geo = new THREE.SphereGeometry(50, 96, 48).scale(-1, 1, 1).rotateY(-Math.PI / 2);
    const foto = [materialFoto(), materialFoto()].map((m, i) => { const e = new THREE.Mesh(geo, m); e.renderOrder = i; escena.add(e); return e; });
    let [abajoF, arribaF] = foto; // la toma nueva entra por encima de la anterior

    let desmontado = false, pedido = 0, actual: Toma360 | null = null, horaActual = 0, sucio = true, entrando = 0;
    let yaw = 0, pitch = 0, vel = 0, fovBase = cont.clientWidth < cont.clientHeight ? 84 : 72;
    const xr = new THREE.Group();
    xr.visible = false;
    escena.add(xr);

    const limpiar = (m: THREE.ShaderMaterial) => { for (const k of ['dia', 'noche']) { (m.uniforms[k].value as THREE.Texture | null)?.dispose(); m.uniforms[k].value = null; } };
    const vaciarXR = () => { for (const s of [...xr.children] as THREE.Sprite[]) { s.material.map?.dispose(); s.material.dispose(); xr.remove(s); } };
    const ponerHora = () => { const u = arribaF.material.uniforms; u.hora.value = u.noche.value ? horaActual : 0; sucio = true; };
    const pedirNoche = async () => {
      const t = actual, m = arribaF.material, n = pedido;
      if (!t || m.uniforms.noche.value) return;
      avisos.current.onNocheLista(false);
      const tex = await textura(archivo(t.id, true)).catch(() => null);
      if (desmontado || n !== pedido || m.uniforms.noche.value) { tex?.dispose(); return; }
      m.uniforms.noche.value = tex;
      avisos.current.onNocheLista(true);
      ponerHora();
    };

    const ir = async (t: Toma360, mirar: boolean) => {
      const n = ++pedido;
      setEstado('cargando');
      const [dia, noche] = await Promise.all([textura(archivo(t.id, false)), horaActual > 0 ? textura(archivo(t.id, true)).catch(() => null) : null]).catch(() => [null, null]);
      if (desmontado || n !== pedido) { dia?.dispose(); noche?.dispose(); return; }
      if (!dia) { setEstado('error'); return; }
      [abajoF, arribaF] = [arribaF, abajoF];
      limpiar(arribaF.material);
      arribaF.renderOrder = 1; abajoF.renderOrder = 0;
      const u = arribaF.material.uniforms;
      u.dia.value = dia; u.noche.value = noche; u.alfa.value = 0;
      if (mirar || !actual) { [yaw, pitch] = t.mira; vel = 0; }
      actual = t;
      entrando = performance.now();
      ponerHora();
      if (horaActual > 0 && !noche) void pedirNoche();
      vaciarXR();
      for (const id of t.van) {
        const b = toma360(id)!, s = marcaXR(b.corto);
        s.position.fromArray(haciaToma(t, b)).multiplyScalar(6);
        s.scale.set(1.5, 0.75, 1);
        s.userData.id = id;
        xr.add(s);
      }
      setEstado('lista');
    };

    // Estéreo: una esfera por ojo. Three.js dibuja la capa 1 solo en el ojo izquierdo y la 2 solo en el derecho.
    const estereo: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
    const cargarEstereo = async () => {
      if (estereo.length || renderer.capabilities.maxTextureSize < 6144) return;
      const texturas = await Promise.all(OJOS.map(texturaEnSegundoPlano)).catch(() => null);
      if (!texturas) return; // sin la versión estéreo queda el panorama común
      if (desmontado) { texturas.forEach((t) => t.dispose()); return; }
      texturas.forEach((t, i) => {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, depthTest: false, depthWrite: false }));
        m.layers.set(i + 1);
        m.renderOrder = -1;
        renderer.initTexture(t);
        escena.add(m);
        estereo.push(m);
      });
    };

    // En los anteojos: rayo del control (o de la mirada, o de la mano) contra las marcas.
    const rayo = new THREE.Raycaster();
    const apuntada = (c: THREE.Object3D) => {
      rayo.camera = camara;
      rayo.ray.origin.setFromMatrixPosition(c.matrixWorld);
      rayo.ray.direction.set(0, 0, -1).transformDirection(c.matrixWorld);
      return rayo.intersectObjects(xr.children)[0]?.object;
    };
    const controles = [0, 1].map((i) => {
      const c = renderer.xr.getController(i);
      const linea = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.05), new THREE.Vector3(0, 0, -5)]), new THREE.LineBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.7, depthTest: false }));
      linea.renderOrder = 6;
      c.add(linea);
      c.addEventListener('select', () => { const s = apuntada(c); if (s) { porMarca.current = true; avisos.current.onToma(s.userData.id); } });
      escena.add(c);
      return c;
    });

    // Mirada: arrastrar (con inercia), rueda o pellizco (zoom)
    let arrastre: { x: number; y: number } | null = null, dist0 = 0;
    const toques = new Map<number, { x: number; y: number }>();
    const usarGiro = { on: false, a: 0, b: 0, g: 0 };
    const zoom = (f: number) => { fovBase = THREE.MathUtils.clamp(f, 35, 95); sucio = true; };
    // Sobre un botón no se captura el puntero: el clic se iría al panorama y el botón no respondería.
    const abajo = (e: PointerEvent) => { if ((e.target as Element).closest('button')) return; toques.set(e.pointerId, { x: e.clientX, y: e.clientY }); arrastre = { x: e.clientX, y: e.clientY }; vel = 0; cont.setPointerCapture(e.pointerId); };
    const mover = (e: PointerEvent) => {
      if (!toques.has(e.pointerId)) return;
      toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (toques.size === 2) {
        const [p, q] = [...toques.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (dist0) zoom(fovBase * (dist0 / d));
        dist0 = d;
        return;
      }
      if (!arrastre || usarGiro.on) return;
      const k = (camara.fov / cont.clientHeight) * (Math.PI / 180);
      vel = (e.clientX - arrastre.x) * k;
      yaw += vel;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - arrastre.y) * k, -1.45, 1.45);
      arrastre = { x: e.clientX, y: e.clientY };
    };
    const arriba = (e: PointerEvent) => { toques.delete(e.pointerId); if (toques.size < 2) dist0 = 0; if (!toques.size) arrastre = null; };
    const rueda = (e: WheelEvent) => { e.preventDefault(); zoom(fovBase + e.deltaY * 0.03); };
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input')) return;
      const g = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
      if (g) { yaw += g[0]; pitch = THREE.MathUtils.clamp(pitch + g[1], -1.45, 1.45); }
    };
    cont.addEventListener('pointerdown', abajo);
    cont.addEventListener('pointermove', mover);
    cont.addEventListener('pointerup', arriba);
    cont.addEventListener('pointercancel', arriba);
    cont.addEventListener('wheel', rueda, { passive: false });
    addEventListener('keydown', tecla);
    const orientacion = (e: DeviceOrientationEvent) => { if (e.alpha == null) return; usarGiro.a = e.alpha; usarGiro.b = e.beta ?? 0; usarGiro.g = e.gamma ?? 0; };
    const redimensionar = () => { renderer.setSize(cont.clientWidth, cont.clientHeight); camara.aspect = cont.clientWidth / cont.clientHeight; sucio = true; };
    addEventListener('resize', redimensionar);

    mando.current = {
      ir,
      hora: (h) => { horaActual = h; if (h > 0) void pedirNoche(); ponerHora(); },
      activarGiro: async () => {
        const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
        if (DOE.requestPermission && (await DOE.requestPermission().catch(() => 'denied')) !== 'granted') return;
        addEventListener('deviceorientation', orientacion);
        usarGiro.on = true;
        setGiro('activo');
      },
      entrarVR: async () => {
        const s = await navigator.xr?.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }).catch(() => null);
        if (!s) return;
        await renderer.xr.setSession(s);
      },
    };
    navigator.xr?.isSessionSupported('immersive-vr').then((hay) => {
      setVr(hay);
      if (hay && !esTelefono()) void cargarEstereo();
    }).catch(() => setVr(false));

    const rad = THREE.MathUtils.degToRad, v = new THREE.Vector3();
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** Lleva cada botón a donde se ve su punto; los que quedan detrás o fuera de cuadro se ocultan. */
    const ubicarMarcas = () => {
      for (const b of marcas.current?.children ?? []) {
        const t = toma360((b as HTMLElement).dataset.id!);
        if (!actual || !t) continue;
        v.fromArray(haciaToma(actual, t)).multiplyScalar(40).applyMatrix4(camara.matrixWorldInverse);
        const adelante = v.z < 0;
        v.applyMatrix4(camara.projectionMatrix);
        const ver = adelante && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        (b as HTMLElement).style.cssText = ver ? `transform:translate(${((v.x + 1) / 2) * cont.clientWidth}px,${((1 - v.y) / 2) * cont.clientHeight}px)` : 'visibility:hidden';
      }
    };
    let pintado = '';
    renderer.setAnimationLoop(() => {
      if (!arrastre && Math.abs(vel) > 1e-4) { yaw += vel; vel *= 0.92; }
      if (usarGiro.on) orientar(camara.quaternion, rad(usarGiro.a), rad(usarGiro.b), rad(usarGiro.g), rad((screen.orientation?.angle as number) ?? 0));
      else camara.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      const enLentes = renderer.xr.isPresenting;
      if (entrando) {
        const k = quieto ? 1 : Math.min(1, (performance.now() - entrando) / 650), s = k * k * (3 - 2 * k);
        arribaF.material.uniforms.alfa.value = s;
        camara.fov = fovBase + (1 - s) * 9; // pequeño avance al entrar
        sucio = true;
        if (k === 1) { entrando = 0; limpiar(abajoF.material); abajoF.material.uniforms.alfa.value = 0; }
      } else camara.fov = fovBase;
      const conEstereo = enLentes && estereo.length > 0 && actual?.id === 'parada' && horaActual < 0.05 && !entrando;
      arribaF.visible = !conEstereo;
      abajoF.visible = entrando > 0;
      xr.visible = enLentes;
      for (const c of controles) c.visible = enLentes;
      // La foto se tomó desde un punto fijo: las esferas y las marcas acompañan a la cabeza para que no se deforme al moverse.
      for (const m of [...foto, ...estereo, xr]) { if (enLentes) m.position.copy(renderer.xr.getCamera().position); else m.position.set(0, 0, 0); }
      for (const e of estereo) e.visible = conEstereo;
      if (enLentes) {
        const vistas = controles.map(apuntada);
        for (const s of xr.children) { const k = vistas.includes(s) ? 1.3 : 1; s.scale.set(1.5 * k, 0.75 * k, 1); }
        pintado = '';
        renderer.render(escena, camara);
        return;
      }
      // Fuera de los lentes solo se redibuja si cambió algo: quieto no gasta batería ni traba equipos lentos.
      const vista = camara.quaternion.toArray().join();
      if (!sucio && vista === pintado) return;
      pintado = vista;
      sucio = false;
      camara.updateProjectionMatrix();
      camara.updateMatrixWorld();
      ubicarMarcas();
      renderer.render(escena, camara);
    });
    return () => {
      desmontado = true;
      mando.current = null;
      renderer.setAnimationLoop(null);
      removeEventListener('resize', redimensionar);
      removeEventListener('keydown', tecla);
      removeEventListener('deviceorientation', orientacion);
      cont.removeEventListener('pointerdown', abajo);
      cont.removeEventListener('pointermove', mover);
      cont.removeEventListener('pointerup', arriba);
      cont.removeEventListener('pointercancel', arriba);
      cont.removeEventListener('wheel', rueda);
      renderer.xr.getSession()?.end().catch(() => {});
      for (const e of foto) { limpiar(e.material); e.material.dispose(); }
      for (const e of estereo) { e.material.map?.dispose(); e.material.dispose(); }
      vaciarXR();
      geo.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => { void mando.current?.ir(toma, !porMarca.current); porMarca.current = false; }, [toma]);
  useEffect(() => { mando.current?.hora(hora); }, [hora]);

  return (
    <div className="vr360" ref={lienzo} role="group" aria-label={`Foto 360°: ${toma.titulo}. Arrastrá o usá las flechas para mirar alrededor`}>
      <div className="vr360-marcas" ref={marcas} data-lista={estado === 'lista'}>
        {toma.van.map((id) => {
          const t = toma360(id)!;
          return (
            <button key={toma.id + id} type="button" data-id={id} onClick={() => { porMarca.current = true; onToma(id); }} aria-label={`Ir a ${t.titulo}`}>
              <i aria-hidden="true" /><span>{t.corto}</span>
            </button>
          );
        })}
      </div>
      {estado !== 'lista' && <p className="vr360-aviso" role="status">{estado === 'error' ? 'No se pudo cargar la foto. Revisá la conexión y elegí el punto de nuevo.' : 'Cargando la foto…'}</p>}
      <div className="vr360-botones">
        {giro === 'disponible' && <button type="button" onClick={() => mando.current?.activarGiro()}>Mover el celular para mirar</button>}
        {vr && <button type="button" onClick={() => mando.current?.entrarVR()}>Ver en los anteojos (VR)</button>}
      </div>
    </div>
  );
}

const horaTexto = (h: number) => (h < 0.15 ? 'Día' : h < 0.75 ? 'Atardecer' : 'Noche');

export default function VistaRender({ onVolver, onVer3D }: { onVolver: () => void; onVer3D?: (vista: string) => void }) {
  const [id, setId] = useState(() => {
    const pedida = new URLSearchParams(location.search).get('toma');
    return FOTOS.some((f) => f.id === pedida) ? pedida! : (toma360(pedida) ?? toma360(null)!).id;
  });
  const [hora, setHora] = useState(() => (new URLSearchParams(location.search).get('luz') === 'noche' ? 1 : 0));
  const [nocheLista, setNocheLista] = useState(true);
  const foto = FOTOS.find((f) => f.id === id);
  const toma = foto ? null : toma360(id);
  // El enlace de la barra del navegador siempre apunta a la toma que se está mirando.
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set('view', 'render');
    url.searchParams.set('toma', id);
    history.replaceState(history.state, '', url);
  }, [id]);
  // En el celular el menú no entra completo: se corre hasta el punto actual.
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    const m = menu.current, b = m?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (m && b) m.scrollTo({ left: b.offsetLeft - (m.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  }, [id]);
  return (
    <main className="vrender">
      {toma
        ? <Panorama toma={toma} hora={hora} onToma={setId} onNocheLista={setNocheLista} />
        : <img className="vrender-foto" src={foto!.src} alt={`Render fotorrealista: ${foto!.titulo}`} />}
      <header className="vrender-barra">
        <button type="button" className="vrender-volver" onClick={onVolver}>← Volver</button>
        {toma && onVer3D && <button type="button" onClick={() => onVer3D(toma.lugar)}>Ver en 3D</button>}
      </header>
      <div className="vrender-pie">
        {toma && (
          <label className="vrender-hora">
            <span>{hora > 0 && !nocheLista ? 'Cargando…' : horaTexto(hora)}</span>
            <input type="range" min={0} max={1} step={0.01} value={hora} onChange={(e) => setHora(Number(e.target.value))} aria-label="De día a noche" aria-valuetext={horaTexto(hora)} />
          </label>
        )}
        <nav ref={menu} aria-label="Puntos de la avenida">
          {TOMAS_360.map((t) => <button key={t.id} type="button" aria-pressed={t.id === id} onClick={() => setId(t.id)}>{t.corto}</button>)}
          {FOTOS.map((f) => <button key={f.id} type="button" className="vrender-fija" aria-pressed={f.id === id} onClick={() => setId(f.id)}>Foto: {f.titulo.toLowerCase()}</button>)}
        </nav>
        <p>Render con trazado de rayos del modelo 3D · Representación ilustrativa de la propuesta · Ciudad: © colaboradores de OpenStreetMap, alturas estimadas</p>
      </div>
    </main>
  );
}
