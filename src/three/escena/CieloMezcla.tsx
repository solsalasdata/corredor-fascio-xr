import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useEnvironment } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { HDRI } from '../util/fuentes';
import { decodificarSinXR } from '../util/gainmapSinXR';
import { cieloNoche } from './cieloNoche';
import { tramoDe } from '../util/momento';

/**
 * Cielo intermedio del deslizador de día a noche: funde los cielos de los dos horarios vecinos y recalcula con esa mezcla
 * la luz ambiente y los reflejos. Solo se usa entre horarios; en cada horario fijo queda su cielo de siempre.
 */
const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
}`;
const frag = /* glsl */ `
#include <common>
uniform sampler2D uA, uB;
uniform float uK, uBrillo;
varying vec3 vDir;
void main() {
  vec2 uv = equirectUv(normalize(vDir));
  // sin derivadas: en la costura del panorama el nivel de detalle automático dejaba una raya
  gl_FragColor = vec4(mix(textureLod(uA, uv, 0.0).rgb, textureLod(uB, uv, 0.0).rgb, uK) * uBrillo, 1.0);
  #include <colorspace_fragment>
}`;
const crear = () => new THREE.ShaderMaterial({
  vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
  uniforms: { uA: { value: null }, uB: { value: null }, uK: { value: 0 }, uBrillo: { value: 1 } },
});

export function CieloMezcla({ momento, luz, fondo, visible }: { momento: number; luz: number; fondo: number; visible: boolean }) {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  const extensions = useMemo(() => decodificarSinXR(gl), [gl]);
  const dia = useEnvironment({ files: HDRI.dia, extensions });
  const dorada = useEnvironment({ files: HDRI.dorada, extensions });
  const tarde = useEnvironment({ files: HDRI.tarde, extensions });
  const noche = cieloNoche();
  const e = useMemo(() => {
    const domo = crear(), ibl = crear(), escena = new THREE.Scene();
    const malla = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), ibl);
    malla.frustumCulled = false;
    escena.add(malla);
    return { domo, ibl, escena, malla, pmrem: new THREE.PMREMGenerator(gl) };
  }, [gl]);
  const ultimo = useRef<{ t: number; k: number; destino: THREE.WebGLRenderTarget | null }>({ t: -1, k: -1, destino: null });

  const poner = (m: THREE.ShaderMaterial, brillo: number) => {
    const { a, b, k } = tramoDe(momento), mapas = { dia, dorada, tarde, noche } as Record<string, THREE.Texture>;
    m.uniforms.uA.value = mapas[a]; m.uniforms.uB.value = mapas[b]; m.uniforms.uK.value = k; m.uniforms.uBrillo.value = brillo;
  };
  const iluminar = () => {
    poner(e.ibl, 1);
    const antes = ultimo.current.destino;
    ultimo.current.destino = e.pmrem.fromScene(e.escena, 0, 0.1, 100);
    scene.environment = ultimo.current.destino.texture;
    antes?.dispose();
  };
  poner(e.domo, fondo);
  useLayoutEffect(() => { scene.environmentIntensity = luz; }, [scene, luz]);
  useLayoutEffect(() => {
    const u = ultimo.current, fondoAntes = scene.background;
    scene.background = null;
    return () => { u.destino?.dispose(); u.destino = null; u.k = -1; scene.environment = null; scene.background = fondoAntes; };
  }, [scene]);
  useEffect(() => () => { e.domo.dispose(); e.ibl.dispose(); e.malla.geometry.dispose(); e.pmrem.dispose(); }, [e]);
  // La luz se recalcula como mucho unas 10 veces por segundo mientras se mueve el deslizador.
  useFrame(({ clock }) => {
    const u = ultimo.current;
    if (u.k === momento || (u.k >= 0 && clock.elapsedTime - u.t < 0.1)) return;
    u.k = momento; u.t = clock.elapsedTime;
    iluminar();
  });
  return visible && (
    <mesh material={e.domo} renderOrder={-1000} frustumCulled={false}>
      <sphereGeometry args={[1000, 48, 24]} />
    </mesh>
  );
}
