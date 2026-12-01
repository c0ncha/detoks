"use client";

import { useState } from "react";
import type { Signals } from "@/lib/api";

const ROWS = [["watched", "Watch it all"], ["liked", "Like"], ["commented", "Comment"], ["shared", "Send"]] as const;
const SETTINGS = [
  { name: "What I set", hold: true, learn_from: 0 },
  { name: "What I like and send", hold: false, learn_from: 0 },
  { name: "A bit of both", hold: false, learn_from: 0.5 },
  { name: "What I watch", hold: false, learn_from: 1 },
];

/** What one action is worth on each feed, and how the "Learn from" setting changes it. Numbers come from GET /signals. */
export default function SignalsCard({ signals }: { signals: Signals }) {
  const [setting, setSetting] = useState(1);
  const s = SETTINGS[setting];
  const detoks = signals.detoks.find((d) => d.hold === s.hold && d.learn_from === s.learn_from) ?? signals.detoks[0], typical = signals.baseline[0];
  const max = Math.max(...signals.detoks.flatMap((d) => ROWS.map(([k]) => d[k])), ...ROWS.map(([k]) => typical[k]));
  return (
    <section aria-label="What your taps are worth" className="rounded-3xl bg-night p-5 lg:p-7">
      <h2 className="text-xl font-bold tracking-tight lg:text-2xl">What your taps are worth</h2>
      <p className="mt-1 text-sm leading-relaxed text-mist">A typical feed cares only how long you watch. Detoks listens to what you choose, or only to what you set. You decide.</p>

      <div className="mt-4 text-xs text-mist">On Detoks, learn from</div>
      <div role="group" aria-label="Learn from" className="mt-1.5 grid grid-cols-2 gap-1 rounded-2xl sm:grid-cols-4 bg-ink p-1">
        {SETTINGS.map((s, i) => (
          <button key={s.name} aria-pressed={setting === i} onClick={() => setSetting(i)}
            className={`min-h-11 rounded-xl px-1 text-xs font-medium leading-tight ${setting === i ? "bg-paper text-ink" : "text-paper/80"}`}>{s.name}</button>
        ))}
      </div>

      <div className="mt-5 space-y-4">
        {ROWS.map(([k, name]) => (
          <div key={k}>
            <div className="mb-1 text-sm font-semibold">{name}</div>
            <Bar label={`${name} on Detoks`} value={detoks[k]} max={max} color="bg-sage" />
            <Bar label={`${name} on a typical feed`} value={typical[k]} max={max} color="bg-stone" />
          </div>
        ))}
      </div>
      <div className="mt-4 flex gap-5 text-xs text-mist">
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-sage" />Detoks</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-stone" />Typical feed</span>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-mist">Points of your feed a topic gains from one action on a brand-new profile, measured by running our ranking code. Later actions move it less.</p>
    </section>
  );
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div role="img" aria-label={`${label}: ${value} points`} title={`${label}: ${value} points`} className="flex items-center gap-2 py-[1px]">
      <span className="h-2.5 flex-1"><span className={`block h-full rounded-r ${color} transition-[width] duration-500 motion-reduce:transition-none`} style={{ width: `${(value / max) * 100}%`, minWidth: value > 0 ? 3 : 0 }} /></span>
      <span className="w-12 text-right text-xs tabular-nums text-paper/85">{value > 0 ? `+${value}` : "0"}</span>
    </div>
  );
}
