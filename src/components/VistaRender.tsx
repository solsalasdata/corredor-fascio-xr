import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { esTelefono } from '../three/util/dispositivo';
import './vistaRender.css';

/**
 * Vista fotorrealista: imágenes renderizadas con trazado de rayos (Blender Cycles, `scripts/render/`).
 * El panorama 360° se mira arrastrando, moviendo el celular (giroscopio) o dentro de los anteojos (WebXR VR).
 * Pesa como una foto: funciona en cualquier celular. En los anteojos se usa la versión estéreo (una imagen por ojo, de
 * más resolución), que se baja recién ahí y da profundidad real.
 */

const BASE = import.meta.env.BASE_URL + 'render/';
const TOMAS = [
  { id: '360', titulo: '360° en la parada', src: BASE + 'parada-360.webp', ojos: [BASE + 'parada-360-izq.webp', BASE + 'parada-360-der.webp'], pano: true },
  { id: 'anden', titulo: 'Andén', src: BASE + 'render-anden.webp', pano: false },
  { id: 'calle', titulo: 'Desde la calle', src: BASE + 'render-parada.webp', pano: false },
] as const;

type Toma = (typeof TOMAS)[number]['id'];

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
function nitida(t: THREE.Texture) {
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
}

/** Decodifica la foto fuera del hilo principal: las dos de 6144 px trababan la página varios segundos. */
async function texturaEnSegundoPlano(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' }));
  t.flipY = false; // ya viene dada vuelta
  t.needsUpdate = true;
  return t;
}

function Panorama({ src, ojos }: { src: string; ojos: readonly string[] }) {
  const lienzo = useRef<HTMLDivElement>(null);
  const [cargando, setCargando] = useState(true);
  const [giro, setGiro] = useState<'no' | 'disponible' | 'activo'>(() => ('DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches ? 'disponible' : 'no'));
  const [vr, setVr] = useState(false);
  const ctl = useRef<{ activarGiro: () => void; entrarVR: () => void } | null>(null);

  useEffect(() => {
    const cont = lienzo.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(cont.clientWidth, cont.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    cont.appendChild(renderer.domElement);
    const escena = new THREE.Scene();
    const camara = new THREE.PerspectiveCamera(70, cont.clientWidth / cont.clientHeight, 0.1, 200);
    const geo = new THREE.SphereGeometry(50, 96, 48);
    geo.scale(-1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: '#888' });
    const esfera = new THREE.Mesh(geo, mat);
    escena.add(esfera);
    new THREE.TextureLoader().load(src, (t) => {
      nitida(t);
      mat.map = t;
      mat.color.set('#fff');
      mat.needsUpdate = true;
      setCargando(false);
    });

    // Estéreo: una esfera por ojo. Three.js dibuja la capa 1 solo en el ojo izquierdo y la 2 solo en el derecho.
    const estereo: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
    let desmontado = false;
    const cargarEstereo = async () => {
      if (estereo.length || renderer.capabilities.maxTextureSize < 6144) return;
      const texturas = await Promise.all(ojos.map(texturaEnSegundoPlano)).catch(() => null);
      if (!texturas) return; // sin la versión estéreo queda el panorama común
      if (desmontado) { texturas.forEach((t) => t.dispose()); return; }
      texturas.forEach((t, i) => {
        nitida(t);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t }));
        m.layers.set(i + 1);
        renderer.initTexture(t);
        escena.add(m);
        estereo.push(m);
      });
    };

    // Mirada: arrastrar (yaw/pitch), rueda o pellizco (zoom)
    // arranca mirando el refugio (centro del equirectangular)
    let yaw = Math.PI / 2, pitch = 0, arrastre: { x: number; y: number } | null = null, dist0 = 0;
    const toques = new Map<number, { x: number; y: number }>();
    const usarGiro = { on: false, a: 0, b: 0, g: 0 };
    // Sobre un botón no se captura el puntero: el clic se iría al panorama y el botón no respondería.
    const abajo = (e: PointerEvent) => { if ((e.target as Element).closest('button')) return; toques.set(e.pointerId, { x: e.clientX, y: e.clientY }); arrastre = { x: e.clientX, y: e.clientY }; cont.setPointerCapture(e.pointerId); };
    const mover = (e: PointerEvent) => {
      if (!toques.has(e.pointerId)) return;
      toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (toques.size === 2) {
        const [p, q] = [...toques.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (dist0) camara.fov = THREE.MathUtils.clamp(camara.fov * (dist0 / d), 35, 95);
        dist0 = d;
        camara.updateProjectionMatrix();
        return;
      }
      if (!arrastre || usarGiro.on) return;
      const k = (camara.fov / cont.clientHeight) * (Math.PI / 180);
      yaw += (e.clientX - arrastre.x) * k;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - arrastre.y) * k, -1.45, 1.45);
      arrastre = { x: e.clientX, y: e.clientY };
    };
    const arriba = (e: PointerEvent) => { toques.delete(e.pointerId); if (toques.size < 2) dist0 = 0; if (!toques.size) arrastre = null; };
    const rueda = (e: WheelEvent) => { e.preventDefault(); camara.fov = THREE.MathUtils.clamp(camara.fov + e.deltaY * 0.03, 35, 95); camara.updateProjectionMatrix(); };
    cont.addEventListener('pointerdown', abajo);
    cont.addEventListener('pointermove', mover);
    cont.addEventListener('pointerup', arriba);
    cont.addEventListener('pointercancel', arriba);
    cont.addEventListener('wheel', rueda, { passive: false });
    const orientacion = (e: DeviceOrientationEvent) => { if (e.alpha == null) return; usarGiro.a = e.alpha; usarGiro.b = e.beta ?? 0; usarGiro.g = e.gamma ?? 0; };
    const redimensionar = () => { renderer.setSize(cont.clientWidth, cont.clientHeight); camara.aspect = cont.clientWidth / cont.clientHeight; camara.updateProjectionMatrix(); };
    addEventListener('resize', redimensionar);

    ctl.current = {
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

    const rad = THREE.MathUtils.degToRad;
    let pintado = '';
    renderer.setAnimationLoop(() => {
      if (usarGiro.on) orientar(camara.quaternion, rad(usarGiro.a), rad(usarGiro.b), rad(usarGiro.g), rad((screen.orientation?.angle as number) ?? 0));
      else camara.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      // La foto se tomó desde un punto fijo: las esferas acompañan a la cabeza para que no se deforme al moverse.
      const enLentes = renderer.xr.isPresenting;
      esfera.visible = !(enLentes && estereo.length);
      for (const m of [esfera, ...estereo]) {
        if (enLentes) m.position.copy(renderer.xr.getCamera().position); else m.position.set(0, 0, 0);
        m.rotation.y = enLentes ? -Math.PI / 2 : 0; // al ponerse los lentes, la parada queda adelante
      }
      // Fuera de los lentes solo se redibuja si cambió algo: quieto no gasta batería ni traba equipos lentos.
      const vista = [...camara.quaternion.toArray(), camara.fov, renderer.domElement.width, renderer.domElement.height, mat.map?.uuid].join();
      if (!enLentes && vista === pintado) return;
      pintado = enLentes ? '' : vista;
      renderer.render(escena, camara);
    });
    return () => {
      desmontado = true;
      renderer.setAnimationLoop(null);
      removeEventListener('resize', redimensionar);
      removeEventListener('deviceorientation', orientacion);
      renderer.xr.getSession()?.end().catch(() => {});
      for (const m of [mat, ...estereo.map((e) => e.material)]) { m.map?.dispose(); m.dispose(); }
      geo.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, [src, ojos]);

  return (
    <div className="vr360" ref={lienzo} aria-label="Panorama 360° de la parada: arrastrá para mirar alrededor">
      {cargando && <p className="vr360-aviso">Cargando el panorama…</p>}
      <div className="vr360-botones">
        {giro === 'disponible' && <button type="button" onClick={() => ctl.current?.activarGiro()}>Mover el celular para mirar</button>}
        {vr && <button type="button" onClick={() => ctl.current?.entrarVR()}>Ver en los anteojos (VR)</button>}
      </div>
      <p className="vr360-ayuda">{giro === 'activo' ? 'Mové el celular para mirar alrededor' : 'Arrastrá para mirar alrededor'}</p>
    </div>
  );
}

export default function VistaRender({ onVolver }: { onVolver: () => void }) {
  const [toma, setToma] = useState<Toma>(() => (new URLSearchParams(location.search).get('toma') as Toma) || '360');
  const actual = TOMAS.find((t) => t.id === toma) ?? TOMAS[0];
  return (
    <main className="vrender">
      <header className="vrender-barra">
        <button type="button" className="vrender-volver" onClick={onVolver}>← Volver</button>
        <nav aria-label="Tomas">
          {TOMAS.map((t) => (
            <button key={t.id} type="button" aria-pressed={t.id === toma} onClick={() => setToma(t.id)}>{t.titulo}</button>
          ))}
        </nav>
      </header>
      {actual.pano ? <Panorama src={actual.src} ojos={actual.ojos} /> : <img className="vrender-foto" src={actual.src} alt={`Render fotorrealista: ${actual.titulo}`} />}
      <p className="vrender-pie">Render con trazado de rayos del modelo 3D · Representación ilustrativa de la propuesta</p>
    </main>
  );
}
