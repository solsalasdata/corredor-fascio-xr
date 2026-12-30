import * as THREE from 'three';
import { PLAZA_ASCENSOR } from '../escena/AscensorUrbano';
import { propuestaConfig, type Waypoint } from '../../config/propuestaConfig';
import { lugarPorId } from '../../config/lugares';
import { T } from '../../config/trazado';
import { useEscena, type Estado } from '../../store/useEscena';

/** Último pedido de waypoint ya aplicado (evita re-aplicar al cambiar de modo). */
let consumido: ReturnType<typeof useEscena.getState>['waypoint'] = null;

export function waypointPendiente(): Waypoint | null {
  const w = useEscena.getState().waypoint;
  if (!w || w === consumido) return null;
  consumido = w;
  return lugarPorId(w.id) ?? propuestaConfig.waypoints.find((x) => x.id === w.id) ?? null;
}

export const waypointPorId = (id: string) => propuestaConfig.waypoints.find((x) => x.id === id)!;

/** Yaw (rotación Y) para mirar desde `desde` hacia `hacia`. */
export function yawHacia(desde: THREE.Vector3Like, hacia: THREE.Vector3Like) {
  return Math.atan2(-(hacia.x - desde.x), -(hacia.z - desde.z));
}

/** Altura del piso en (x,z): vereda o calzada según el estado. */
export function alturaPiso(x: number, z: number, estado: Estado) {
  const cordon = estado === 'actual' ? T.medioAnchoCalzada : T.cordonPropuesta;
  const frentePlaza = x > PLAZA_ASCENSOR.x0 && x < PLAZA_ASCENSOR.x1;
  if (z > cordon || z < -(frentePlaza ? T.medioAnchoCalzada : cordon)) return T.alturaCordon;
  return 0;
}

export const VISTA_INICIAL = { pos: new THREE.Vector3(20, 9.5, 6.5), objetivo: new THREE.Vector3(-4, 1.2, -8.5) };
