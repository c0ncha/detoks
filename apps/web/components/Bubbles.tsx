"use client";

import { useEffect, useRef, useState } from "react";
import { BIN, H, W, place, radius, rawRadius, shareOf, step, type Node } from "@/lib/bubbles";

export interface Topic { id: number; name: string; want: number; watched: number } // shares of 1

interface Props {
  topics: Topic[];
  raised: Set<number>;            // topics the viewer turned up
  enough: boolean;                // enough watching to compare with what was asked for
  selected: number | null;
  onSelect: (id: number) => void;
  onWant: (id: number, share: number) => void;
  onBan: (id: number) => void;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (name: string) => name.split(" & ")[0];

/**
 * One bubble per topic. The outline is how much of it you want, the fill is how much of your watching it has been.
 * Drag a bubble to move it, drag its handle to resize it, drop it on the target to ban it; arrow keys work too.
 * Every bubble carries its name, because 13 colors can't be told apart. Color says what you did: sun = turned up,
 * and an ember halo = you're watching more of it than you asked for.
 */
export default function Bubbles({ topics, raised, enough, selected, onSelect, onWant, onBan }: Props) {
  const ids = topics.map((t) => t.id);
  const idKey = ids.join();
  const [nodes, setNodes] = useState<Node[]>(() => place(ids, []));
  const [drag, setDrag] = useState<{ id: number; kind: "move" | "resize"; moved: boolean; overBin: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const start = useRef({ x: 0, y: 0 });
  const held = drag?.kind === "move" && drag.moved ? drag.id : null;
  const radiiKey = topics.map((t) => Math.round(radius(t.want))).join();

  // Settle after anything that changes sizes, the set of topics, or what's being held.
  useEffect(() => {
    const list = idKey ? idKey.split(",").map(Number) : [];
    const radii = new Map(list.map((id, i) => [id, Number(radiiKey.split(",")[i])]));
    const r = (id: number) => radii.get(id) ?? 0;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, current: Node[] | null = null, raf = 0;
    const tick = () => {
      setNodes((prev) => {
        let next = { nodes: place(list, current ?? prev), speed: 1 };
        for (let i = 0; i < (calm ? 150 : 1); i++) next = step(next.nodes, r, held);
        // While dragging, the held bubble follows the finger (set elsewhere), so always build on the latest nodes.
        current = null;
        if (!calm && (next.speed > 0.06 || frame < 10) && frame++ < 400) raf = requestAnimationFrame(tick);
        return next.nodes;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [idKey, radiiKey, held]);

  const toSvg = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
  };
  const at = (id: number) => nodes.find((n) => n.id === id);

  const down = (e: React.PointerEvent, id: number, kind: "move" | "resize") => {
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    start.current = toSvg(e);
    onSelect(id);
    setDrag({ id, kind, moved: false, overBin: false });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toSvg(e), n = at(drag.id);
    if (!n) return;
    if (drag.kind === "resize") {
      onWant(drag.id, shareOf(Math.hypot(p.x - n.x, p.y - n.y)));
      return;
    }
    if (!drag.moved && Math.hypot(p.x - start.current.x, p.y - start.current.y) < 5) return;
    setNodes((prev) => prev.map((m) => (m.id === drag.id ? { ...m, x: p.x, y: p.y, vx: 0, vy: 0 } : m)));
    setDrag({ ...drag, moved: true, overBin: Math.hypot(p.x - BIN.x, p.y - BIN.y) < BIN.r + 10 });
  };
  const up = () => {
    if (drag?.overBin) onBan(drag.id);
    setDrag(null);
  };
  const key = (e: React.KeyboardEvent, t: Topic) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") onWant(t.id, t.want + 0.04);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") onWant(t.id, t.want - 0.04);
    else if (e.key === "Delete" || e.key === "Backspace") onBan(t.id);
    else if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onSelect(t.id);
  };

  // The held bubble is drawn last so it passes over the others.
  const order = [...topics].sort((a, b) => Number(a.id === (drag?.id ?? selected)) - Number(b.id === (drag?.id ?? selected)));
  const sel = topics.find((t) => t.id === selected);
  const selNode = sel && at(sel.id);
  const spot = sel && selNode && { x: selNode.x + radius(sel.want) * 0.707, y: selNode.y - radius(sel.want) * 0.707 };

  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="block w-full touch-none select-none" role="group" aria-label="Topics"
      onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
      <g data-testid="ban-target" className={`transition-opacity ${drag?.moved ? "opacity-100" : "opacity-40"}`} aria-hidden>
        <circle cx={BIN.x} cy={BIN.y} r={BIN.r} className={drag?.overBin ? "fill-ember/40 stroke-ember" : "fill-ink/60 stroke-mist"} strokeWidth={1.5} strokeDasharray="4 4" />
        <text x={BIN.x} y={BIN.y + 4} textAnchor="middle" className="fill-paper text-[11px] font-medium">Ban</text>
      </g>
      {order.map((t) => {
        const n = at(t.id);
        if (!n) return null;
        const r = radius(t.want), fill = rawRadius(t.watched), over = enough && fill > r + 1;
        const name = short(t.name), size = Math.min(16, Math.max(9, (r * 1.75) / Math.max(name.length * 0.56, 2.5)));
        const on = t.id === selected, up_ = raised.has(t.id);
        return (
          <g key={t.id} role="button" tabIndex={0} aria-pressed={on}
            aria-label={`${t.name}: ${pct(t.want)} wanted, ${pct(t.watched)} of your watching`}
            transform={`translate(${n.x} ${n.y})`} onPointerDown={(e) => down(e, t.id, "move")} onKeyDown={(e) => key(e, t)}
            className="cursor-grab outline-none active:cursor-grabbing [&:focus-visible>circle:first-child]:stroke-paper">
            <circle r={r} strokeWidth={on ? 3 : 1.75}
              className={`${up_ ? "fill-sun/10" : "fill-sage/10"} ${on ? "stroke-paper" : up_ ? "stroke-sun" : "stroke-sage/70"}`} />
            {over && <circle r={Math.min(fill, r + 14)} className="fill-none stroke-ember/60" strokeWidth={2} strokeDasharray="3 4" />}
            {t.watched > 0 && <circle r={Math.min(fill, r - 2)} className={up_ ? "fill-sun/45" : "fill-sage/45"} />}
            <text textAnchor="middle" y={r > 34 ? 0 : 3} fontSize={size} className="pointer-events-none fill-paper font-semibold">{name}</text>
            {r > 34 && <text textAnchor="middle" y={size} fontSize={10.5} className="pointer-events-none fill-paper/80 tabular-nums">{pct(t.want)}</text>}
            <title>{`${t.name}: you want ${pct(t.want)}, you've watched ${pct(t.watched)}`}</title>
          </g>
        );
      })}
      {sel && spot && !held && (
        <g data-testid="resize-handle" className="cursor-nwse-resize" onPointerDown={(e) => down(e, sel.id, "resize")} aria-hidden>
          <circle cx={spot.x} cy={spot.y} r={18} fill="transparent" />
          <circle cx={spot.x} cy={spot.y} r={8} className="fill-paper stroke-ink" strokeWidth={2} />
        </g>
      )}
    </svg>
  );
}
