import { SLOTS } from '../../shared/nutrition.ts';
import type { Meal, Slot } from '../../shared/nutrition.ts';

export const SLOT_COLOR: Record<Slot, string> = {
  breakfast: '#c9175c',
  lunch: '#ffc42e',
  dinner: '#1f7a83',
  snack: '#8d5fb8',
};

const n = (v: number) => Math.round(v).toLocaleString();

/** The day as a plate: it fills up as you eat, and the empty part is what is left. */
export function Plate({ meals, target }: { meals: Meal[]; target: number | null }) {
  const eaten = meals.reduce((s, m) => s + m.totals.kcal, 0);
  const full = Math.max(target ?? eaten, eaten, 1);
  const point = (at: number) => `${104 * Math.sin(at)} ${-104 * Math.cos(at)}`;
  let angle = 0;
  const wedges = SLOTS.map((slot) => {
    const kcal = meals.filter((m) => m.slot === slot).reduce((s, m) => s + m.totals.kcal, 0);
    const from = angle;
    angle += Math.min((kcal / full) * Math.PI * 2, Math.PI * 2 - 0.0001);
    return { slot, kcal, d: `M0 0L${point(from)}A104 104 0 ${angle - from > Math.PI ? 1 : 0} 1 ${point(angle)}Z` };
  }).filter((w) => w.kcal > 0);

  const left = target === null ? null : target - eaten;
  const big = left === null ? n(eaten) : n(Math.abs(left));
  const small = left === null ? 'kcal eaten' : left < 0 ? 'kcal over' : 'kcal left';
  // The number sits in the empty part while there is room, and on a small dish once there is not
  const roomy = left !== null && left / full > 0.36;
  const mid = (angle + Math.PI * 2) / 2;
  const [x, y] = roomy && eaten > 0 ? [60 * Math.sin(mid), -60 * Math.cos(mid)] : [0, 0];

  return (
    <svg className="plate" viewBox="-130 -130 260 260" role="img" aria-label={`${n(eaten)} kcal eaten${left === null ? '' : `, ${big} ${small}`}`}>
      <circle cy="5" r="124" fill="#3d0726" />
      <circle r="124" fill="#fff" />
      <circle r="106" fill="var(--pale)" />
      {wedges.map((w) => <path key={w.slot} d={w.d} fill={SLOT_COLOR[w.slot]} stroke="#fff" strokeWidth="3" strokeLinejoin="round" />)}
      {!roomy && eaten > 0 && <circle r="52" fill="#fff" />}
      <text x={x} y={y + 4} className="plate-big">{big}</text>
      <text x={x} y={y + 24} className="plate-small">{small}</text>
    </svg>
  );
}
