/** Layout physics for the topic bubbles: pulled to the middle, pushed apart where they touch. Pure, no React. */
export interface Node { id: number; x: number; y: number; vx: number; vy: number; r: number }

export const W = 360;
export const H = 330;
const MIN_R = 25;  // big enough to hold a name and a fingertip
const GAP = 3;
const FILL = 0.52; // share of the canvas the bubbles cover

/** Radius whose area is proportional to a share of the whole (shares sum to 1). */
export const rawRadius = (share: number) => Math.sqrt((FILL * W * H * Math.max(share, 0)) / Math.PI);
export const radius = (share: number) => Math.max(MIN_R, rawRadius(share));
export const shareOf = (r: number) => (Math.PI * r * r) / (FILL * W * H);

/** New nodes start on a ring, so the first layout is the same every time. A topic that comes back grows in. */
export function place(ids: number[], old: Node[], target: (id: number) => number): Node[] {
  return ids.map((id, i) => old.find((n) => n.id === id) ?? {
    id, vx: 0, vy: 0, r: old.length ? 4 : target(id),
    x: W / 2 + Math.cos((i / ids.length) * 2 * Math.PI) * 90,
    y: H / 2 + Math.sin((i / ids.length) * 2 * Math.PI) * 80,
  });
}

/** A bubble at its new size, nudged only as far as needed to stay on the canvas. */
export function resized(n: Node, r: number): Node {
  const k = Math.min(r, H / 2 - 1);
  return { ...n, r, x: Math.min(W - k, Math.max(k, n.x)), y: Math.min(H - k, Math.max(k, n.y)) };
}

/** One frame: sizes ease toward their targets while the bubbles make room. Also returns how much changed. */
export function step(nodes: Node[], target: (id: number) => number): { nodes: Node[]; speed: number } {
  const next = nodes.map((n) => ({ ...n }));
  for (const n of next) {
    n.r += (target(n.id) - n.r) * 0.16;
    n.vx = (n.vx + (W / 2 - n.x) * 0.012) * 0.72;
    n.vy = (n.vy + (H / 2 - n.y) * 0.015) * 0.72;
    n.x += n.vx;
    n.y += n.vy;
  }
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < next.length; i++) for (let j = i + 1; j < next.length; j++) {
      const a = next[i], b = next[j];
      const dx = b.x - a.x || 0.01, dy = b.y - a.y || 0.01;
      const d = Math.hypot(dx, dy), overlap = a.r + b.r + GAP - d;
      if (overlap <= 0) continue;
      a.x -= (dx / d) * overlap * 0.5; a.y -= (dy / d) * overlap * 0.5;
      b.x += (dx / d) * overlap * 0.5; b.y += (dy / d) * overlap * 0.5;
    }
    for (const n of next) {
      const k = Math.min(n.r, H / 2 - 1);
      n.x = Math.min(W - k, Math.max(k, n.x));
      n.y = Math.min(H - k, Math.max(k, n.y));
    }
  }
  const speed = Math.max(0, ...next.map((n, i) => Math.hypot(n.x - nodes[i].x, n.y - nodes[i].y) + Math.abs(n.r - nodes[i].r)));
  return { nodes: next, speed };
}

const MIN_SHARE = 0.005;

/**
 * One topic set to `share`. Topics the viewer set before (`pinned`) stay where they put them and the rest make room,
 * until there is no room left: then the pinned ones shrink in proportion too. The total stays 1.
 */
export function setShare(mix: Record<number, number>, id: number, share: number, pinned: number[] = []): Record<number, number> {
  const ids = Object.keys(mix).map(Number).filter((k) => k !== id);
  if (ids.length === 0) return { [id]: 1 };
  const s = Math.min(0.85, Math.max(MIN_SHARE, share));
  const fixed = ids.filter((k) => pinned.includes(k)), free = ids.filter((k) => !pinned.includes(k));
  const sum = (of: number[]) => of.reduce((t, k) => t + mix[k], 0);
  const fixedTotal = sum(fixed), room = 1 - s;
  const forFixed = Math.min(fixedTotal, room - MIN_SHARE * free.length);
  const spread = (of: number[], total: number) => {
    const before = sum(of);
    return of.map((k) => [k, before > 0 ? (mix[k] / before) * total : total / of.length]);
  };
  return { ...Object.fromEntries(free.length ? [...spread(fixed, forFixed), ...spread(free, room - forFixed)] : spread(fixed, room)), [id]: s };
}
