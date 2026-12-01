/** Layout physics for the topic bubbles: pulled to the middle, pushed apart where they touch. Pure, no React. */
export interface Node { id: number; x: number; y: number; vx: number; vy: number }

export const W = 360;
export const H = 330;
/** The ban target, bottom right. Bubbles flow around it; only one being dragged can touch it. */
export const BIN = { x: W - 30, y: H - 30, r: 26 };
const MIN_R = 25;  // big enough to hold a name and a fingertip
const GAP = 3;
const FILL = 0.56; // share of the canvas the bubbles cover

/** Radius whose area is proportional to a share of the whole (shares sum to 1). */
export const rawRadius = (share: number) => Math.sqrt((FILL * W * H * Math.max(share, 0)) / Math.PI);
export const radius = (share: number) => Math.max(MIN_R, rawRadius(share));
export const shareOf = (r: number) => (Math.PI * r * r) / (FILL * W * H);

/** New nodes start on a ring, so the first layout is the same every time. */
export function place(ids: number[], old: Node[]): Node[] {
  return ids.map((id, i) => old.find((n) => n.id === id) ?? {
    id, vx: 0, vy: 0,
    x: W / 2 + Math.cos((i / ids.length) * 2 * Math.PI) * 90,
    y: H / 2 + Math.sin((i / ids.length) * 2 * Math.PI) * 80,
  });
}

/** One frame. `held` stays where the finger is. Returns the new nodes and how fast the fastest one moved. */
export function step(nodes: Node[], r: (id: number) => number, held: number | null): { nodes: Node[]; speed: number } {
  const next = nodes.map((n) => ({ ...n }));
  for (const n of next) {
    if (n.id === held) continue;
    n.vx = (n.vx + (W / 2 - n.x) * 0.006) * 0.82;
    n.vy = (n.vy + (H / 2 - n.y) * 0.008) * 0.82;
    n.x += n.vx;
    n.y += n.vy;
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < next.length; i++) for (let j = i + 1; j < next.length; j++) {
      const a = next[i], b = next[j];
      const dx = b.x - a.x || 0.01, dy = b.y - a.y || 0.01;
      const d = Math.hypot(dx, dy), overlap = r(a.id) + r(b.id) + GAP - d;
      if (overlap <= 0) continue;
      const share = a.id === held ? 0 : b.id === held ? 1 : 0.5; // how much of the push moves a
      a.x -= (dx / d) * overlap * share; a.y -= (dy / d) * overlap * share;
      b.x += (dx / d) * overlap * (1 - share); b.y += (dy / d) * overlap * (1 - share);
    }
    for (const n of next) {
      if (n.id === held) continue;
      const k = Math.min(r(n.id), W / 2 - 1);
      const bx = n.x - BIN.x, by = n.y - BIN.y, d = Math.hypot(bx, by) || 1, inside = k + BIN.r + GAP - d;
      if (inside > 0) { n.x += (bx / d) * inside; n.y += (by / d) * inside; }
      n.x = Math.min(W - k, Math.max(k, n.x));
      n.y = Math.min(H - k, Math.max(k, n.y));
    }
  }
  const speed = Math.max(0, ...next.map((n, i) => Math.hypot(n.x - nodes[i].x, n.y - nodes[i].y)));
  return { nodes: next, speed };
}

/** `share` for one topic; everything else shrinks or grows in proportion, so the total stays 1. */
export function setShare(mix: Record<number, number>, id: number, share: number): Record<number, number> {
  const s = Math.min(0.85, Math.max(0.005, share));
  const others = Object.entries(mix).filter(([k]) => Number(k) !== id);
  const total = others.reduce((sum, [, v]) => sum + v, 0);
  const rest = others.map(([k, v]) => [k, total > 0 ? (v / total) * (1 - s) : (1 - s) / others.length]);
  return { ...Object.fromEntries(rest), [id]: others.length ? s : 1 };
}
