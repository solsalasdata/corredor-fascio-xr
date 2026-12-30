import type { Horario } from '../../store/useEscena';

/** Momento del día del deslizador (0 = pleno día, 1 = noche) y dónde cae cada horario fijo. */
export const MOMENTOS: { h: Exclude<Horario, 'nublado'>; t: number }[] = [
  { h: 'dia', t: 0 }, { h: 'dorada', t: 0.4 }, { h: 'tarde', t: 0.65 }, { h: 'noche', t: 1 },
];
export const momentoDe = (h: Horario) => MOMENTOS.find((m) => m.h === h)?.t ?? 0;
/** Horario al que corresponde un punto del deslizador (las farolas se encienden al anochecer, en 0,82). */
export const horarioDe = (t: number): Horario => (t < 0.2 ? 'dia' : t < 0.52 ? 'dorada' : t < 0.82 ? 'tarde' : 'noche');

/** Tramo del día en que cae `t`: horarios de cada extremo y avance entre ellos. */
export function tramoDe(t: number) {
  const i = Math.min(MOMENTOS.length - 2, Math.max(0, MOMENTOS.findIndex((_, k) => k < MOMENTOS.length - 1 && t <= MOMENTOS[k + 1].t)));
  const a = MOMENTOS[i], b = MOMENTOS[i + 1];
  return { a: a.h, b: b.h, k: Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) };
}
/** ¿Está justo en un horario fijo? Ahí se usa su cielo sin mezclar. */
export const enHorarioFijo = (t: number) => MOMENTOS.some((m) => Math.abs(m.t - t) < 0.004);

/** Valor que acompaña al deslizador, dado el de cada horario. */
export function segunMomento(t: number, dia: number, dorada: number, tarde: number, noche: number) {
  const v = { dia, dorada, tarde, noche }, { a, b, k } = tramoDe(t);
  return v[a] + (v[b] - v[a]) * k;
}
