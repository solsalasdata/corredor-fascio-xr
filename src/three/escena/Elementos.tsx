import * as THREE from 'three';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { cajaMundo } from '../util/geometria';
import { geoArbol } from '../util/arboles';
import { lienzo, textura } from '../util/texturas';
import { desregistrarExtra, registrarExtra, useGrupo, useMat } from '../util/materiales';

type V3 = [number, number, number];

/** Caja simple. `esc` = repetición de textura en metros (UV en coordenadas de mundo). */
export function Caja({
  p, s, m, esc, sombra = true, rot,
}: { p: V3; s: V3; m: THREE.Material; esc?: number; sombra?: boolean; rot?: V3 }) {
  const geo = useMemo(() => (esc ? cajaMundo(s[0], s[1], s[2], esc) : null), [s, esc]);
  return (
    <mesh position={p} rotation={rot} material={m} castShadow={sombra} receiveShadow>
      {geo ? <primitive object={geo} attach="geometry" /> : <boxGeometry args={s} />}
    </mesh>
  );
}

/** Caja definida por sus límites (x0..x1, y0..y1, z0..z1). */
export function Bloque({ x, y, z, m, esc, sombra }: { x: [number, number]; y: [number, number]; z: [number, number]; m: THREE.Material; esc?: number; sombra?: boolean }) {
  const s: V3 = [x[1] - x[0], y[1] - y[0], z[1] - z[0]];
  const p: V3 = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2];
  return <Caja p={p} s={s} m={m} esc={esc} sombra={sombra} />;
}

/**
 * Cordón de vereda con la arista superior redondeada del lado de la calle (como los cordones de hormigón reales).
 * `z` = [borde, borde] de la franja; `calle` = lado de la calzada (−1 → z menor, +1 → z mayor).
 */
export function Cordon({ x, z, alto, calle, m, radio = 0.04 }: { x: [number, number]; z: [number, number]; alto: number; calle: 1 | -1; m: THREE.Material; radio?: number }) {
  const geo = useMemo(() => {
    const w = Math.abs(z[1] - z[0]), r = Math.min(radio, alto * 0.45, w * 0.45);
    // Perfil en (u = distancia desde la cara de la calle, v = altura)
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0, alto - r);
    s.quadraticCurveTo(0, alto, r, alto);
    s.lineTo(w, alto);
    s.lineTo(w, 0);
    s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: x[1] - x[0], bevelEnabled: false, curveSegments: 4 });
    // extrusión en +Z local → a lo largo de X; perfil u → Z del mundo
    g.rotateY(-Math.PI / 2);          // (u, v, d) → (-d, v, u)
    g.scale(-1, 1, calle === 1 ? -1 : 1); // d → +X; u crece hacia la vereda
    g.translate(x[0], 0, calle === 1 ? Math.max(z[0], z[1]) : Math.min(z[0], z[1]));
    if (calle === -1) {
      // un solo espejo invierte el sentido de las caras: se reordenan los triángulos
      for (const nombre of ['position', 'uv'] as const) {
        const a = g.attributes[nombre] as THREE.BufferAttribute, n = a.itemSize;
        for (let i = 0; i < a.count; i += 3) for (let k = 0; k < n; k++) {
          const t = a.array[(i + 1) * n + k];
          a.array[(i + 1) * n + k] = a.array[(i + 2) * n + k];
          a.array[(i + 2) * n + k] = t;
        }
      }
    }
    g.computeVertexNormals();
    return g;
  }, [x, z, alto, calle, radio]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={m} receiveShadow />;
}

/** Textura emisiva para carteles con texto (letrero del colectivo, etc). */
export function useCartel(texto: string, color: string, fondo = '#0b0b0b', w = 512, h = 64) {
  const grupo = useGrupo();
  const mat = useMemo(() => {
    const c = lienzo(w, h, (ctx) => {
      ctx.fillStyle = fondo;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = color;
      // la letra se achica si el texto no entra (ej. destinos largos del colectivo)
      let fs = Math.round(h * 0.7);
      ctx.font = `bold ${fs}px Inter, Arial, sans-serif`;
      const ancho = ctx.measureText(texto).width;
      if (ancho > w * 0.94) { fs = Math.floor((fs * w * 0.94) / ancho); ctx.font = `bold ${fs}px Inter, Arial, sans-serif`; }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(texto, w / 2, h / 2 + 2);
    });
    const t = textura(c);
    const m = new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 1.2, roughness: 0.4, userData: { cartel: true } });
    registrarExtra(grupo, m);
    return m;
  }, [texto, color, fondo, w, h, grupo]);
  useEffect(() => () => { desregistrarExtra(grupo, mat); mat.map?.dispose(); mat.dispose(); }, [mat, grupo]);
  return mat;
}

// Colectivo y Auto: ver Vehiculos.tsx

// ───────────────────────── Figura de escala (persona) ─────────────────────────
export function Persona({ position, rotation = 0, sentada = false, escala = 1 }: { position: V3; rotation?: number; sentada?: boolean; escala?: number }) {
  const m = useMat();
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={escala}>
      {sentada ? (
        <>
          <mesh position={[0, 0.8, 0]} material={m.figura} castShadow>
            <capsuleGeometry args={[0.18, 0.42, 4, 10]} />
          </mesh>
          <Caja p={[0.22, 0.5, 0]} s={[0.45, 0.16, 0.34]} m={m.figura} />
          <Caja p={[0.42, 0.25, 0]} s={[0.12, 0.5, 0.3]} m={m.figura} />
          <mesh position={[0, 1.27, 0]} material={m.figura} castShadow>
            <sphereGeometry args={[0.11, 14, 12]} />
          </mesh>
        </>
      ) : (
        <>
          {[0.1, -0.1].map((z) => (
            <mesh key={z} position={[0, 0.47, z]} material={m.figura} castShadow>
              <capsuleGeometry args={[0.075, 0.78, 4, 8]} />
            </mesh>
          ))}
          <mesh position={[0, 1.18, 0]} scale={[0.75, 1, 1]} material={m.figura} castShadow>
            <capsuleGeometry args={[0.2, 0.42, 4, 10]} />
          </mesh>
          {[0.25, -0.25].map((z) => (
            <mesh key={'b' + z} position={[0, 1.08, z]} material={m.figura} castShadow>
              <capsuleGeometry args={[0.055, 0.5, 4, 8]} />
            </mesh>
          ))}
          <mesh position={[0, 1.62, 0]} material={m.figura} castShadow>
            <sphereGeometry args={[0.11, 14, 12]} />
          </mesh>
        </>
      )}
    </group>
  );
}

/** Persona en silla de ruedas (accesibilidad). */
export function PersonaSillaRuedas({ position, rotation = 0 }: { position: V3; rotation?: number }) {
  const m = useMat();
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[0.3, -0.3].map((z) => (
        <mesh key={z} position={[-0.1, 0.32, z]} material={m.aceroOscuro} castShadow>
          <torusGeometry args={[0.3, 0.025, 8, 24]} />
        </mesh>
      ))}
      <Caja p={[0, 0.5, 0]} s={[0.45, 0.05, 0.5]} m={m.aceroOscuro} />
      <Caja p={[-0.24, 0.75, 0]} s={[0.04, 0.5, 0.5]} m={m.aceroOscuro} />
      <Persona position={[-0.05, 0.05, 0]} sentada />
    </group>
  );
}

// ───────────────────────────── Árbol ─────────────────────────────
export function Arbol({ position, tipo = 'verde', escala = 1, semilla = 1, cazuela = false }: { position: V3; tipo?: 'verde' | 'lapacho' | 'seco'; escala?: number; semilla?: number; cazuela?: boolean }) {
  const m = useMat();
  const copa = tipo === 'lapacho' ? m.follajeLapacho : tipo === 'seco' ? m.follajeSeco : m.follaje;
  const geo = geoArbol(tipo, semilla);
  const giro = (semilla * 2.399) % (Math.PI * 2);
  return (
    <group position={position}>
      {cazuela && (
        <>
          {/* Cazuela de hormigón con tierra (como las de la vereda real) */}
          {([[0, 0.62], [0, -0.62], [0.62, 0], [-0.62, 0]] as const).map(([x, z], i) => (
            <Caja key={i} p={[x, 0.03, z]} s={x === 0 ? [1.3, 0.1, 0.06] : [0.06, 0.1, 1.18]} m={m.hormigon} sombra={false} />
          ))}
          <Caja p={[0, -0.02, 0]} s={[1.18, 0.02, 1.18]} m={m.tierra} sombra={false} />
        </>
      )}
      <group scale={escala} rotation={[0, giro, 0]}>
        <mesh geometry={geo.tronco} material={m.tronco} castShadow receiveShadow />
        <mesh geometry={geo.hojas} material={copa} castShadow receiveShadow />
      </group>
    </group>
  );
}

// ───────────────────────────── Luminaria ─────────────────────────────
/** Luminaria de calle. `haciaZ` = sentido hacia la calzada (+1 o -1). */
export function Luminaria({ position, tipo, haciaZ = -1 }: { position: V3; tipo: 'sodio' | 'led'; haciaZ?: 1 | -1 }) {
  const m = useMat();
  const h = tipo === 'sodio' ? 8 : 7;
  return (
    <group position={position}>
      <mesh position={[0, h / 2, 0]} material={tipo === 'sodio' ? m.hormigonOscuro : m.aceroOscuro} castShadow>
        <cylinderGeometry args={[tipo === 'sodio' ? 0.09 : 0.07, tipo === 'sodio' ? 0.14 : 0.1, h, 10]} />
      </mesh>
      <mesh position={[0, (h - 0.2) / 2, haciaZ * 1.42]} material={m.conoLuz}>
        <cylinderGeometry args={[0.2, 4.4, h - 0.2, 24, 1, true]} />
      </mesh>
      <Caja p={[0, h - 0.05, (haciaZ * 1.3) / 2]} s={[0.08, 0.08, 1.3]} m={tipo === 'sodio' ? m.aceroOxidado : m.aceroOscuro} />
      {tipo === 'sodio' ? (
        <Caja p={[0, h - 0.15, haciaZ * 1.4]} s={[0.35, 0.18, 0.6]} m={m.ledSodio} />
      ) : (
        <>
          <Caja p={[0, h - 0.02, haciaZ * 1.45]} s={[0.32, 0.08, 0.75]} m={m.aceroOscuro} />
          <Caja p={[0, h - 0.07, haciaZ * 1.45]} s={[0.26, 0.02, 0.65]} m={m.ledCalido} sombra={false} />
        </>
      )}
    </group>
  );
}

/** Cartel plano con texto (material del grupo actual, recortable en el comparador). */
export function Cartel({ texto, color = '#ffffff', fondo = '#1d3b6e', ancho, alto, position, rotation, px = 64 }: { texto: string; color?: string; fondo?: string; ancho: number; alto: number; position: V3; rotation?: V3; px?: number }) {
  const w = Math.round((ancho / alto) * px);
  const mat = useCartel(texto, color, fondo, Math.max(64, w), px);
  return (
    <mesh position={position} rotation={rotation} material={mat}>
      <planeGeometry args={[ancho, alto]} />
    </mesh>
  );
}

/** Hace "crecer" su contenido desde el suelo al montarse (transición antes/después). */
export function Aparecer({ children, retardo = 0, duracion = 0.9 }: { children: ReactNode; retardo?: number; duracion?: number }) {
  const ref = useRef<THREE.Group>(null);
  const t0 = useRef<number | null>(null);
  // Mientras crece no se puede unir para los lentes (ver FusionXR).
  const [datos] = useState(() => ({ creciendo: true }));
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    if (t0.current === null) t0.current = clock.elapsedTime;
    const k = Math.min(1, Math.max(0, (clock.elapsedTime - t0.current - retardo) / duracion));
    const e = 1 - Math.pow(1 - k, 3);
    g.scale.set(1, Math.max(0.001, e), 1);
    g.visible = k > 0;
    g.userData.creciendo = k < 1;
  });
  return <group ref={ref} scale={[1, 0.001, 1]} userData={datos}>{children}</group>;
}
