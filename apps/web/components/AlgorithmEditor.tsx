"use client";

import { useRef, useState } from "react";
import { api, type FeedItem, type RankerState, type Steer } from "@/lib/api";
import { setShare } from "@/lib/bubbles";
import Bubbles, { type Topic } from "./Bubbles";

interface Props {
  state: RankerState;
  steer: Steer;
  upNext: FeedItem[];
  seen: { seen: number; total: number };
  beside: boolean; // a panel beside the phone on wide screens; otherwise always a sheet over it
  /** Apply a change. `mix` replaces what the algorithm had worked out; the promise resolves when the feed has changed. */
  onChange: (change: Partial<Steer>) => Promise<unknown>;
  onReset: () => Promise<unknown>;
  onClose: () => void;
}

const ENOUGH_SECONDS = 90; // below this, "you watch more X than you asked for" would be a claim about nothing
const label = "font-mono text-[10px] uppercase tracking-[0.12em] text-mist";
const LEARN = [
  { name: "What I set", does: "Only these bubbles. Nothing I do moves them.", hold: true, learn_from: 0 },
  { name: "What I like and send", does: "Likes, comments and sends count. Watching doesn\u2019t.", hold: false, learn_from: 0 },
  { name: "A bit of both", does: "Watching counts some.", hold: false, learn_from: 0.5 },
  { name: "What I watch", does: "Watching counts most, like a typical feed.", hold: false, learn_from: 1 },
];
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** "Your algorithm": the viewer's controls over what Detoks shows them. Every change re-picks the feed at once. */
export default function AlgorithmEditor({ state, steer, upNext, seen, beside, onChange, onReset, onClose }: Props) {
  const [draft, setDraft] = useState<Record<number, number> | null>(null); // a mix being edited, not yet confirmed
  const [selected, setSelected] = useState<number | null>(null);
  const edits = useRef(0);
  // While a bubble is being resized, everything else shows as it was when the resize began ("click off" ends it).
  const [frozen, setFrozen] = useState<{ id: number; mix: Record<number, number> } | null>(null);
  const [overBan, setOverBan] = useState(false);
  const shelf = useRef<HTMLDivElement>(null);

  const mix = draft ?? Object.fromEntries(state.topics.map((t) => [t.root_id, t.share]));
  const seconds = state.topics.reduce((s, t) => s + t.watched_seconds, 0);
  const topics: Topic[] = [...state.topics].sort((a, b) => a.root_id - b.root_id).map((t) => ({
    id: t.root_id, name: t.category, watched: seconds > 0 ? t.watched_seconds / seconds : 0,
    want: (frozen && frozen.id !== t.root_id ? frozen.mix[t.root_id] : mix[t.root_id]) ?? 0,
  }));
  const raised = new Set(steer.pinned);
  const sel = topics.find((t) => t.id === selected);

  const select = (id: number | null) => {
    if (id !== selected) setFrozen(null);
    setSelected(id);
  };
  const want = (id: number, share: number) => {
    if (frozen?.id !== id) setFrozen({ id, mix });
    const next = setShare(mix, id, share, steer.pinned);
    const n = ++edits.current;
    setDraft(next);
    onChange({ mix: next, less: {}, pinned: [...steer.pinned.filter((p) => p !== id), id] }).then(() => { if (edits.current === n) setDraft(null); });
  };
  const learn = (m: (typeof LEARN)[number]) => {
    if (!m.hold) { onChange({ hold: false, learn_from: m.learn_from }); return; }
    // Keep exactly what's on screen: from here only the bubbles change it.
    onChange({ hold: true, learn_from: 0, mix, less: {} });
  };
  const ban = (id: number) => {
    edits.current++;
    setDraft(null);
    select(null);
    onChange({ blocked: [...steer.blocked.filter((b) => b !== id), id] });
  };
  const reset = async () => {
    edits.current++;
    setDraft(null);
    select(null);
    await onReset();
  };

  const over = topics.filter((t) => t.watched > t.want + 0.1).sort((a, b) => (b.watched - b.want) - (a.watched - a.want))[0];
  const enough = seconds >= ENOUGH_SECONDS;
  const finding = !enough ? "Shape what you see." : over
    ? `You're watching more ${over.name} than you asked for.` : "You're watching about what you asked for.";

  return (
    <div className={`absolute inset-0 z-30 flex items-end ${beside ? "lg:static lg:z-auto lg:block lg:h-full lg:w-[26rem] lg:shrink-0" : ""}`}>
      <div role="dialog" aria-label="Your algorithm"
        onPointerDown={(e) => { if (!(e.target as Element).closest("[data-bubbles]")) select(null); }}
        className={`no-scrollbar max-h-[94%] w-full overflow-y-auto rounded-t-3xl bg-night/95 px-5 pb-10 text-paper backdrop-blur ${beside ? "lg:h-full lg:max-h-full lg:rounded-none lg:border-l lg:border-paper/10 lg:bg-ink" : ""}`}>
        <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between bg-night/95 px-5 py-3.5">
          <button onClick={reset} className="text-sm text-mist hover:text-paper">Reset</button>
          <h2 className="text-[15px] font-semibold">Your algorithm</h2>
          <button onClick={onClose} className="text-sm font-semibold text-sage">Done</button>
        </div>

        <p className="text-center text-lg font-semibold leading-snug">{finding}</p>
        <p className="mt-1 text-center text-xs text-mist">Outline: wanted. Fill: watched. Yellow: set by you.</p>
        <div data-bubbles>
        <Bubbles topics={topics} raised={raised} enough={enough} editing={frozen?.id ?? null} banTarget={shelf}
          selected={selected} onSelect={select} onOverBan={setOverBan} onWant={want} onBan={ban} />
        </div>
        <div ref={shelf} data-testid="ban-target"
          className={`mt-1 flex min-h-14 flex-wrap items-center gap-2 rounded-2xl border border-dashed px-3 py-2 transition-colors ${overBan ? "border-ember bg-ember/35" : "border-ember/50 bg-ember/10"}`}>
          <span className="text-xs font-medium text-ember">{state.banned.length ? "Banned" : "Drop a bubble here to ban it"}</span>
          {state.banned.map((b) => (
            <button key={b.root_id} aria-label={`Allow ${b.category} again`} onClick={() => onChange({ blocked: steer.blocked.filter((x) => x !== b.root_id) })}
              className="flex min-h-10 items-center gap-2 rounded-full bg-ember px-3.5 text-sm font-semibold text-ink active:scale-95">{b.category}<span aria-hidden>↩</span></button>
          ))}
        </div>

        <div data-bubbles className="mt-2 flex min-h-12 items-center justify-center gap-2">
          {sel ? (
            <>
              <button aria-label={`Less ${sel.name}`} onClick={() => want(sel.id, sel.want * 0.6)} className="h-11 flex-1 rounded-full bg-paper/10 text-sm font-medium active:scale-95">Less</button>
              <div className="w-32 text-center leading-tight">
                <div className="truncate text-sm font-semibold">{sel.name}</div>
                <div className="text-xs tabular-nums text-mist">{pct(sel.want)} of your feed</div>
              </div>
              <button aria-label={`More ${sel.name}`} onClick={() => want(sel.id, sel.want * 1.35 + 0.03)} className="h-11 flex-1 rounded-full bg-sage text-sm font-semibold text-ink active:scale-95">More</button>
              {frozen
                ? <button aria-label={`Set ${sel.name}`} onClick={() => select(null)} className="h-11 rounded-full bg-sun px-4 text-sm font-semibold text-ink active:scale-95">Set</button>
                : <button aria-label={`Ban ${sel.name}`} onClick={() => ban(sel.id)} className="h-11 rounded-full px-3 text-sm text-ember">Ban</button>}
            </>
          ) : <p className="text-center text-sm text-mist">Tap a bubble, then drag its dot to resize it.</p>}
        </div>

        <h3 className={`${label} mt-5`}>Up next</h3>
        <ol aria-label="Up next" className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
          {upNext.map((item) => (
            <li key={item.pid} className="relative h-32 w-[4.6rem] shrink-0 overflow-hidden rounded-lg bg-paper/10">
              <video src={`${item.clip_url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 size-full object-cover" aria-hidden />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink to-transparent px-1.5 pb-1.5 pt-6 text-[11px] font-semibold leading-tight">{item.category}</span>
            </li>
          ))}
          {upNext.length === 0 && <li className="py-3 text-sm text-mist">Nothing matches. Loosen a rule or allow a topic.</li>}
        </ol>

        <Slider name="Variety" left="Stick to what I like" right="Surprise me" value={steer.variety} onChange={(variety) => onChange({ variety })} />
        <h3 className={`${label} mt-7`}>Learn from</h3>
        <div role="radiogroup" aria-label="Learn from" className="mt-2 grid grid-cols-2 gap-2">
          {LEARN.map((m) => {
            const on = m.hold ? steer.hold : !steer.hold && steer.learn_from === m.learn_from;
            return (
              <button key={m.name} role="radio" aria-checked={on} onClick={() => learn(m)}
                className={`min-h-16 rounded-2xl border px-3 py-2 text-left active:scale-[.98] ${on ? "border-sage bg-sage/20" : "border-paper/15"}`}>
                <span className="block text-sm font-semibold">{m.name}</span>
                <span className="block text-xs leading-snug text-mist">{m.does}</span>
              </button>
            );
          })}
        </div>

        <Rules steer={steer} state={state} onChange={onChange} />

        {steer.blocked_subtopics.length > 0 && (
          <>
            <h3 className={`${label} mt-7`}>Blocked kinds</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {steer.blocked_subtopics.map((t) => (
                <li key={t}>
                  <button aria-label={`Allow ${t} again`} onClick={() => onChange({ blocked_subtopics: steer.blocked_subtopics.filter((x) => x !== t) })}
                    className="rounded-full border border-ember/50 px-3 py-2 text-sm">{t} <span aria-hidden className="ml-1 text-mist">Allow</span></button>
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className={`${label} mt-7`}>History</h3>
        <p className="mt-1.5 text-sm">You&rsquo;ve seen {seen.seen} of {seen.total} clips. None repeats until you&rsquo;ve seen them all.</p>
        <p className="mt-8 text-xs leading-relaxed text-mist">Your profile, history and comments live on this device and nowhere else. Reset erases them.</p>
      </div>
    </div>
  );
}

function Slider({ name, left, right, value, onChange }: { name: string; left: string; right: string; value: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(value);
  const [from, setFrom] = useState(value);
  if (from !== value) { setFrom(value); setV(value); } // Reset, or a change made elsewhere
  return (
    <div className="mt-7">
      <h3 className={label}>{name}</h3>
      <input type="range" aria-label={name} min={0} max={1} step={0.05} value={v}
        onChange={(e) => { setV(Number(e.target.value)); onChange(Number(e.target.value)); }}
        className="mt-2 h-8 w-full accent-sage" />
      <div className="flex justify-between text-xs text-mist"><span>{left}</span><span>{right}</span></div>
    </div>
  );
}

function Rules({ steer, state, onChange }: Pick<Props, "steer" | "state" | "onChange">) {
  const [words, setWords] = useState("");
  const [match, setMatch] = useState<{ words: string; hides: number } | null>(null);
  const asked = useRef(0);
  const clean = words.trim();

  const type = (text: string) => {
    setWords(text);
    const n = ++asked.current;
    if (!text.trim()) { setMatch(null); return; }
    api.ruleMatches(text.trim()).then((m) => { if (asked.current === n) setMatch(m); }).catch(() => {});
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clean) return;
    if (!steer.rules.includes(clean)) onChange({ rules: [...steer.rules, clean] });
    asked.current++;
    setWords("");
    setMatch(null);
  };

  return (
    <section className="mt-7">
      <h3 className={label}>Rules</h3>
      <form onSubmit={add} className="mt-2 flex gap-2">
        <input aria-label="Keep out words or phrases" value={words} maxLength={60} onChange={(e) => type(e.target.value)}
          placeholder="Keep out… e.g. weight loss"
          className="h-11 min-w-0 flex-1 rounded-full border border-paper/15 bg-transparent px-4 text-base placeholder:text-stone focus:border-sage focus:outline-none" />
        <button aria-label="Add rule" disabled={!clean} className="h-11 rounded-full bg-paper/10 px-4 text-sm font-medium disabled:opacity-40">Add</button>
      </form>
      <p role="status" className="mt-1.5 min-h-5 text-xs text-sun">
        {match && clean && (match.hides === 0 ? "No clips match yet." : `hides ${match.hides} ${match.hides === 1 ? "clip" : "clips"}`)}
      </p>
      {steer.rules.length > 0 && (
        <ul className="mt-1 divide-y divide-paper/10 border-y border-paper/10">
          {steer.rules.map((r) => (
            <li key={r} className="flex items-center justify-between py-1 text-sm">
              <span>No &ldquo;{r}&rdquo;</span>
              <span className="flex items-center gap-2 text-xs tabular-nums text-mist">
                {state.rules.find((x) => x.words === r)?.hides ?? "…"} hidden
                <button aria-label={`Remove rule ${r}`} onClick={() => onChange({ rules: steer.rules.filter((x) => x !== r) })} className="size-11 text-lg text-paper">×</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
