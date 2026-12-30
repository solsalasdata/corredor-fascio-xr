import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { T, RECORRIDO_PEATON } from '../../config/trazado';
import { PLAZA_ASCENSOR } from '../escena/AscensorUrbano';
import { useEscena } from '../../store/useEscena';
import { suave } from '../util/geometria';
import { alturaPiso, waypointPendiente, waypointPorId, yawHacia } from './waypoints';
import type { Vec3, Waypoint } from '../../config/propuestaConfig';
import { ignorarAtajo } from '../../ui/atajos';

/**
 * Modo 1: peatón a escala 1:1 por toda la Av. Fascio (de Av. Senador Pérez a Balcarce).
 * Arrastrar para mirar, WASD / flechas para caminar (Shift = trotar). En celular y tablet,
 * joystick en pantalla y botón de trote; la barra de recorrido permite saltar a cualquier tramo.
 */
/** En el simulador de visor la cámara va a 1,68 m, la altura de ojos de un pasajero de pie. */
const alturaOjos = () => (useEscena.getState().simVR ? 1.68 : T.alturaOjos);

/** Límite norte del peatón en x: la explanada del Ascensor llega más lejos que la vereda. */
const zMinEn = (x: number) => (x > PLAZA_ASCENSOR.x0 + 0.5 && x < PLAZA_ASCENSOR.x1 - 0.5 ? PLAZA_ASCENSOR.z0 + 0.6 : -T.lineaFachada + 0.35);

/** Límite sur: las rejas, columnas y pilares de los frentes avanzan hasta 1 m sobre la línea municipal. */
const Z_MAX = T.lineaFachada - 1.3;

/** Último salto de la barra ya atendido (sobrevive al desmontaje del control). */
let saltoAtendido = 0;

export function ControlPeaton() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const wp = useEscena((s) => s.waypoint);
  const salto = useEscena((s) => s.saltoPeaton);
  const paso = useRef(0);
  const st = useRef({ pos: new THREE.Vector3(), yaw: 0, pitch: 0 });
  const anim = useRef<{ p0: THREE.Vector3; p1: THREE.Vector3; y0: number; y1: number; q0: number; q1: number; k: number; dur: number } | null>(null);
  const teclas = useRef(new Set<string>());

  const irA = (w: Waypoint & { aPie?: Vec3 }, instantaneo = false) => {
    const desde = w.aPie ?? w.posicion;
    const p1 = new THREE.Vector3(
      Math.max(RECORRIDO_PEATON[0], Math.min(RECORRIDO_PEATON[1], desde[0])), 0, 0,
    );
    p1.z = Math.max(zMinEn(p1.x), Math.min(Z_MAX, desde[2]));
    const obj = new THREE.Vector3(...w.objetivo);
    const yaw1 = yawHacia(p1, obj);
    const ojo = alturaOjos() + alturaPiso(p1.x, p1.z, useEscena.getState().estado);
    const pitch1 = Math.atan2(obj.y - ojo, Math.hypot(obj.x - p1.x, obj.z - p1.z));
    const s = st.current;
    if (instantaneo) { s.pos.copy(p1); s.yaw = yaw1; s.pitch = pitch1; return; }
    let y0 = s.yaw;
    while (yaw1 - y0 > Math.PI) y0 += 2 * Math.PI;
    while (yaw1 - y0 < -Math.PI) y0 -= 2 * Math.PI;
    // saltos largos por la avenida tardan un poco más (se ve el desplazamiento)
    const dur = Math.min(3.2, 1.4 + s.pos.distanceTo(p1) / 140);
    anim.current = { p0: s.pos.clone(), p1, y0, y1: yaw1, q0: s.pitch, q1: pitch1, k: 0, dur };
  };

  useEffect(() => {
    const w = waypointPendiente() ?? waypointPorId('refugio');
    const s = st.current;
    s.pos.set(camera.position.x, 0, camera.position.z);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    s.yaw = e.y;
    s.pitch = Math.max(-1.2, Math.min(1.2, e.x));
    irA(w);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const w = waypointPendiente();
    if (w) irA(w);
  }, [wp]); // eslint-disable-line react-hooks/exhaustive-deps

  // salto desde la barra de recorrido: vereda sur, mirando hacia el lado al que se avanza
  useEffect(() => {
    if (!salto || salto.n <= saltoAtendido) return;
    saltoAtendido = salto.n;
    const s = st.current;
    const x = Math.max(RECORRIDO_PEATON[0], Math.min(RECORRIDO_PEATON[1], salto.x));
    // misma vereda (norte o sur) que se venía caminando; desde la calzada, a la vereda sur
    // franja libre de la vereda en ambos estados: pasado el cordón actual (±9 m) y antes de rejas,
    // pilares y fachadas (que arrancan a ~10 m); fuera de la explanada
    const lado = s.pos.z <= -T.cordonPropuesta ? -1 : 1;
    const z = lado * (T.medioAnchoCalzada + 0.6);
    const dir = x >= s.pos.x ? 1 : -1;
    irA({ id: 'salto', titulo: '', corto: '', posicion: [x, 0, z], objetivo: [x + dir * 30, 1.6, z - lado * 2], modoSugerido: 'peaton' });
  }, [salto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = gl.domElement;
    let arrastrando = false, lx = 0, ly = 0;
    const down = (e: PointerEvent) => { arrastrando = true; lx = e.clientX; ly = e.clientY; };
    const move = (e: PointerEvent) => {
      if (!arrastrando) return;
      const s = st.current;
      s.yaw += (e.clientX - lx) * 0.0042;
      s.pitch = Math.max(-1.2, Math.min(1.2, s.pitch + (e.clientY - ly) * 0.0042));
      lx = e.clientX; ly = e.clientY;
      anim.current = null;
    };
    const up = () => { arrastrando = false; };
    const kd = (e: KeyboardEvent) => { if (!ignorarAtajo(e)) teclas.current.add(e.code); };
    const ku = (e: KeyboardEvent) => teclas.current.delete(e.code);
    const blur = () => teclas.current.clear();
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    el.style.touchAction = 'none';
    el.focus();
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, [gl]);

  useFrame((_, dt) => {
    const s = st.current;
    const a = anim.current;
    if (a) {
      a.k = Math.min(1, a.k + dt / a.dur);
      const e = suave(a.k);
      s.pos.lerpVectors(a.p0, a.p1, e);
      s.yaw = a.y0 + (a.y1 - a.y0) * e;
      s.pitch = a.q0 + (a.q1 - a.q0) * e;
      if (a.k >= 1) anim.current = null;
    } else {
      const k = teclas.current;
      const joy = useEscena.getState().joystick;
      let fwd = joy.y, der = joy.x;
      if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) der += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) der -= 1;
      if (k.has('KeyQ')) s.yaw += dt * 1.5;
      if (k.has('KeyE')) s.yaw -= dt * 1.5;
      const trote = k.has('ShiftLeft') || k.has('ShiftRight') || useEscena.getState().trotar;
      const v = (trote ? 4.2 : 1.6) * dt;
      if (fwd || der) {
        paso.current += Math.min(1, Math.hypot(fwd, der)) * v;
        const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
        s.pos.x += (-sy * fwd + cy * der) * v;
        s.pos.z += (-cy * fwd - sy * der) * v;
        s.pos.x = Math.max(RECORRIDO_PEATON[0], Math.min(RECORRIDO_PEATON[1], s.pos.x));
        s.pos.z = Math.max(zMinEn(s.pos.x), Math.min(Z_MAX, s.pos.z));
      }
    }
    const piso = alturaPiso(s.pos.x, s.pos.z, useEscena.getState().estado);
    // leve balanceo de la cabeza al caminar (un paso ≈ 0,75 m)
    const balanceo = anim.current ? 0 : Math.sin((paso.current / 0.75) * Math.PI) * 0.012;
    const objetivoY = alturaOjos() + piso + balanceo;
    useEscena.getState().setPosPeaton(s.pos.x);
    camera.position.set(s.pos.x, camera.position.y + (objetivoY - camera.position.y) * Math.min(1, dt * 8), s.pos.z);
    if (a) camera.position.y = objetivoY;
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ');
  });
  return null;
}
