"use client";

import type { RankerState } from "@/lib/api";

// Colors go to the top topics by rank, so the strip never shows two topics in one color; the rest are
// neutral. Always shown next to the topic's name, never alone.
const TOPIC_COLORS = ["bg-sage", "bg-lake", "bg-ochre", "bg-heather", "bg-ember"];
const TOP_N = TOPIC_COLORS.length;
const colorAt = (rank: number) => TOPIC_COLORS[rank] ?? "bg-stone";
const MIN_LISTED_SHARE = 0.01;

function finding(state: RankerState): string {
  const [a, b] = state.topics;
  if (!a) return "";
  return b && b.share > 0.12 ? `Mostly ${a.category}, then ${b.category}` : `Mostly ${a.category}`;
}

/** Time watched, in this feed and earlier ones. */
function watched(state: RankerState): string {
  const s = state.topics.reduce((sum, t) => sum + t.watched_seconds, 0);
  return s < 60 ? `${Math.round(s)} s watched` : `${(s / 60).toFixed(1)} min watched`;
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

/**
 * Live "what the ranker is doing" strip, shown over the feed. One finding sentence, the latest change,
 * and a stacked strip of topic shares that animates when they move. Tap to open the full panel.
 */
export function YourFeedStrip({ state, held, onOpen }: { state: RankerState; held: boolean; onOpen: () => void }) {
  const top = state.topics.slice(0, TOP_N);
  const rest = 1 - top.reduce((s, t) => s + t.share, 0);
  return (
    <section aria-label="Your feed" className="w-full">
      <button onClick={onOpen} className="w-full text-left [text-shadow:0_1px_2px_rgba(0,0,0,.6)]">
        <div className="flex items-baseline justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-paper/85">
          <span>Your feed</span>
          <span className="truncate text-sun">{held ? "Only what you set" : state.last_change}</span>
        </div>
        <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-paper/15">
          {top.map((t, rank) => (
            <span key={t.root_id} title={`${t.category} ${pct(t.share)}`}
              className={`${colorAt(rank)} h-full border-r border-ink/40 transition-[width] duration-700 ease-out motion-reduce:transition-none`}
              style={{ width: `${t.share * 100}%` }} />
          ))}
          {rest > 0.005 && <span className="h-full bg-paper/25" style={{ width: `${rest * 100}%` }} />}
        </div>
        <div className="mt-1 truncate text-xs text-paper/90">{finding(state)} · {watched(state)}</div>
      </button>
    </section>
  );
}

/** The full picture: every topic's share, what the viewer asked for, and a reset. */
export function YourFeedPanel({ state, onReset, onClose }: {
  state: RankerState; onReset: () => void; onClose: () => void;
}) {
  const listed = state.topics.filter((t) => t.share >= MIN_LISTED_SHARE);
  const minor = state.topics.length - listed.length;
  return (
    <div className="absolute inset-0 z-30 flex items-end bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-label="Your feed" onClick={(e) => e.stopPropagation()}
        className="max-h-[80%] w-full overflow-y-auto rounded-t-3xl bg-night px-5 pb-8 pt-3 text-paper">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-mist/40" />
        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-mist">
          {state.ranker === "detoks" ? "Detoks · learns from what you choose" : "Baseline · learns from what you watch"}
        </div>
        <h2 className="mt-1 font-serif text-2xl">{finding(state)}</h2>
        {state.last_change && <p className="mt-1 text-sm text-sun">Last change: {state.last_change}</p>}

        <ul className="mt-5 divide-y divide-paper/10 border-y border-paper/10">
          {listed.map((t, rank) => (
            <li key={t.root_id} className="flex items-center gap-3 py-2.5 text-sm">
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${colorAt(rank)}`} />
              <span className="flex-1">
                {t.category}
                {state.less.includes(t.category) && <span className="ml-2 text-xs text-mist">· showing less</span>}
              </span>
              <span className="font-mono tabular-nums text-mist">{pct(t.share)}</span>
            </li>
          ))}
        </ul>
        {minor > 0 && <p className="mt-3 text-sm text-mist">{minor} other topics under 1%</p>}
        {state.blocked.length > 0 && (
          <p className="mt-3 text-sm text-mist">Hidden: {state.blocked.join(", ")}</p>
        )}

        <div className="mt-6 flex gap-3">
          <button onClick={onReset} className="flex-1 rounded-full border border-paper/20 py-3 text-sm font-medium">Reset what it learned</button>
          <button onClick={onClose} className="flex-1 rounded-full bg-paper/10 py-3 text-sm font-medium">Done</button>
        </div>
      </div>
    </div>
  );
}
