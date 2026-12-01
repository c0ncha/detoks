"use client";

import { useEffect, useRef, useState } from "react";
import { H, W, place, radius, rawRadius, resized, shareOf, step, type Node } from "@/lib/bubbles";

export interface Topic { id: number; name: string; want: number; watched: number } // shares of 1

interface Props {
  topics: Topic[];
  raised: Set<number>;            // topics the viewer set by hand
  editing: number | null;         // the topic being resized: everything else holds still until it's null again
  banTarget: React.RefObject<HTMLElement | null>;
  enough: boolean;                // enough watching to compare with what was asked for
  selected: number | null;
  onSelect: (id: number | null) => void;
  onOverBan: (over: boolean) => void;
  onWant: (id: number, share: number) => void;
  onBan: (id: number) => void;
}

const REST = 0.12; // when nothing moves more than this per frame, the layout has settled
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (name: string) => name.split(" & ")[0];

/**
 * One bubble per topic. The outline is how much of it you want, the fill is how much of your watching it has been.
 * Drag a bubble's handle to resize it, or drop the bubble on the ban shelf; arrow keys work too. Nothing else moves
 * while you do: the others make room, animated, once you let go of it and click elsewhere.
 * Every bubble carries its name, because 13 colors can't be told apart. Color says what you did: sun = you set it,
 * and an ember halo = you're watching more of it than you asked for.
 */
export default function Bubbles({ topics, raised, enough, editing, banTarget, selected, onSelect, onOverBan, onWant, onBan }: Props) {
  const ids = topics.map((t) => t.id);
  const idKey = ids.join();
  const [nodes, setNodes] = useState<Node[]>(() => place(ids, [], (id) => radius(topics.find((t) => t.id === id)!.want)));
  const [drag, setDrag] = useState<{ id: number; kind: "move" | "resize"; moved: boolean; over: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const start = useRef({ x: 0, y: 0, cx: 0, cy: 0, reach: 0 }); // where the finger and the bubble were, and the gap to the rim
  const latest = useRef(nodes);
  useEffect(() => { latest.current = nodes; }, [nodes]);
  const paused = editing !== null || drag !== null;
  const radiiKey = topics.map((t) => Math.round(radius(t.want))).join();
  const edited = topics.find((t) => t.id === editing);
  // The bubble being edited takes its new size at once, so letting go of it never makes it jump back first.
  if (edited && nodes.some((n) => n.id === edited.id && Math.abs(n.r - radius(edited.want)) > 0.01)) {
    setNodes(nodes.map((n) => (n.id === edited.id ? resized(n, radius(edited.want)) : n)));
  }

  // Settle after anything that changes sizes or the set of topics, but never while the viewer has hold of something.
  useEffect(() => {
    if (paused) return;
    const list = idKey ? idKey.split(",").map(Number) : [];
    const radii = new Map(list.map((id, i) => [id, Number(radiiKey.split(",")[i])]));
    const r = (id: number) => radii.get(id) ?? 0;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, raf = 0;
    // The next frame is scheduled out here, never inside a state updater: React may run those twice, and the second
    // animation would have no one to stop it.
    const tick = () => {
      let next = { nodes: place(list, latest.current, r), speed: 1 };
      for (let i = 0; i < (calm ? 200 : 1); i++) next = step(next.nodes, r);
      latest.current = next.nodes;
      setNodes(next.nodes);
      if (!calm && (next.speed > REST || frame < 10) && frame++ < 240) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [idKey, radiiKey, paused]);

  const toSvg = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
  };
  const at = (id: number) => nodes.find((n) => n.id === id);

  const down = (e: React.PointerEvent, id: number, kind: "move" | "resize") => {
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    const p = toSvg(e), n = at(id), want = topics.find((t) => t.id === id)?.want ?? 0;
    start.current = { ...p, cx: n?.x ?? 0, cy: n?.y ?? 0, reach: n ? Math.hypot(p.x - n.x, p.y - n.y) - rawRadius(want) : 0 };
    onSelect(id);
    setDrag({ id, kind, moved: false, over: false });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toSvg(e), n = at(drag.id);
    if (!n) return;
    if (drag.kind === "resize") {
      onWant(drag.id, shareOf(Math.max(0, Math.hypot(p.x - start.current.cx, p.y - start.current.cy) - start.current.reach)));
      return;
    }
    if (!drag.moved && Math.hypot(p.x - start.current.x, p.y - start.current.y) < 5) return;
    setNodes((prev) => prev.map((m) => (m.id === drag.id ? { ...m, x: p.x, y: p.y, vx: 0, vy: 0 } : m)));
    const bin = banTarget.current?.getBoundingClientRect();
    const over = !!bin && e.clientY >= bin.top - 12 && e.clientY <= bin.bottom + 12;
    onOverBan(over);
    setDrag({ ...drag, moved: true, over });
  };
  const up = () => {
    if (drag?.over) onBan(drag.id);
    onOverBan(false);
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
  const spot = sel && selNode && { x: selNode.x + selNode.r * 0.707, y: selNode.y - selNode.r * 0.707 };

  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="relative z-[1] block w-full touch-none select-none overflow-visible" role="group" aria-label="Topics"
      onPointerMove={move} onPointerDown={() => onSelect(null)}
      onPointerUp={up} onPointerCancel={() => { onOverBan(false); setDrag(null); }}>
      {order.map((t) => {
        const n = at(t.id);
        if (!n) return null;
        const r = n.r, fill = rawRadius(t.watched), over = enough && fill > r + 1;
        const name = short(t.name), size = Math.min(16, Math.max(9, (r * 1.75) / Math.max(name.length * 0.56, 2.5)));
        const on = t.id === selected, up_ = raised.has(t.id);
        return (
          <g key={t.id} role="button" tabIndex={0} aria-pressed={on}
            aria-label={`${t.name}: ${pct(t.want)} wanted, ${pct(t.watched)} of your watching`}
            transform={`translate(${n.x} ${n.y})`} onPointerDown={(e) => down(e, t.id, "move")} onKeyDown={(e) => key(e, t)}
            className="cursor-grab outline-none active:cursor-grabbing [&:focus-visible>circle:first-child]:stroke-paper">
            <circle r={r} strokeWidth={on ? 3 : 1.75}
              className={`${t.id === editing ? "fill-night/85" : drag?.over && drag.id === t.id ? "fill-ember/50" : up_ ? "fill-sun/10" : "fill-sage/10"} ${on ? "stroke-paper" : up_ ? "stroke-sun" : "stroke-sage/70"}`} />
            {over && <circle r={Math.min(fill, r + 14)} className="fill-none stroke-ember/60" strokeWidth={2} strokeDasharray="3 4" />}
            {t.watched > 0 && <circle r={Math.min(fill, r - 2)} className={up_ ? "fill-sun/45" : "fill-sage/45"} />}
            <text textAnchor="middle" y={r > 34 ? 0 : 3} fontSize={size} className="pointer-events-none fill-paper font-semibold">{name}</text>
            {r > 34 && <text textAnchor="middle" y={size} fontSize={10.5} className="pointer-events-none fill-paper/80 tabular-nums">{pct(t.want)}</text>}
            <title>{`${t.name}: you want ${pct(t.want)}, you've watched ${pct(t.watched)}`}</title>
          </g>
        );
      })}
      {sel && spot && !(drag?.kind === "move" && drag.moved) && (
        <g data-testid="resize-handle" className="cursor-nwse-resize" onPointerDown={(e) => down(e, sel.id, "resize")} aria-hidden>
          <circle cx={spot.x} cy={spot.y} r={18} fill="transparent" />
          <circle cx={spot.x} cy={spot.y} r={8} className="fill-paper stroke-ink" strokeWidth={2} />
        </g>
      )}
    </svg>
  );
}
