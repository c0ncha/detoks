"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Decision, type DeviceBody, type FeedbackKind, type FeedItem, type FeedStatus, type RankerName, type RankerState, type Recap, type Steer, type WatchEventIn } from "@/lib/api";
import { setShare } from "@/lib/bubbles";
import { addComment, applyFeedback, clearViewer, emptySteer, loadComments, saveLog, saveSteer, startFeed, type FeedLog } from "@/lib/viewer";
import AlgorithmEditor from "./AlgorithmEditor";
import BehindTheScenes from "./BehindTheScenes";
import { Pencil } from "./icons";
import HorizonProgress from "./HorizonProgress";
import SetCard from "./SetCard";
import VideoCard from "./VideoCard";
import { YourFeedPanel, YourFeedStrip } from "./YourFeed";

type Row =
  | { kind: "video"; key: string; item: FeedItem; decision?: Decision }
  | { kind: "break"; key: string; message: string; minutes: number }
  | { kind: "end"; key: string; status: FeedStatus };

interface Props {
  userId: string;
  ranker: RankerName;
  label?: string;
  dailyCapMinutes?: number;
  feedSize?: number;
  header?: React.ReactNode; // shown top-left over the video, beside the progress line
  /** Show the "Behind the scenes" panel (beside the phone on wide screens). Undefined = no panel slot at all. */
  behindScenes?: boolean;
  onCloseBehindScenes?: () => void;
}

const EDIT_PAUSE_MS = 120; // while a bubble or slider is being dragged, ask for a new feed at most this often
const AHEAD = 5; // clips asked for beyond the ones kept

const pidsOf = (rows: Row[]) => rows.flatMap((r) => (r.kind === "video" ? [r.item.pid] : []));

/** `kept` followed by a new answer. Cards that didn't change keep their identity, so their video doesn't reload. */
function merge(prev: Row[], kept: Row[], items: FeedItem[], status: FeedStatus, decision: Decision | null): Row[] {
  const rows: Row[] = [...kept];
  if (status.state === "break") rows.push({ kind: "break", key: `break-${rows.length}`, message: status.message, minutes: status.minutes_watched });
  for (const item of items) {
    const before = prev[rows.length];
    const same = before?.kind === "video" && before.item.pid === item.pid;
    rows.push({ kind: "video", key: `v-${item.pid}-${rows.length}`, item: same ? before.item : item, decision: decision ?? undefined });
  }
  if (status.state === "ended" || items.length === 0) rows.push({ kind: "end", key: "end", status });
  return rows;
}

/**
 * A vertical swipe feed for one viewer and one ranker. The device holds the profile (lib/viewer.ts) and asks the API
 * what comes next; the API stores nothing. After every action the clips the viewer hasn't reached are picked again:
 *   a like, send or edit   keeps only the clip on screen, so the change shows on the next swipe
 *   watching or skipping   also keeps the next clip, which is already loaded, so swiping stays smooth
 * New card types (e.g. a challenge prompt) go in `Row`, merge() and the render switch below.
 */
export default function Feed({ userId, ranker, label, dailyCapMinutes, feedSize, header, behindScenes, onCloseBehindScenes }: Props) {
  // Parents remount Feed (via `key`) to start a new feed; see FeedPage/ComparePage.
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedTotal, setFeedTotal] = useState<number | null>(null); // finite feeds only
  const [rankerState, setRankerState] = useState<RankerState | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [setNumber, setSetNumber] = useState(1);
  const [seen, setSeen] = useState({ seen: 0, total: 0 });
  const [upNext, setUpNext] = useState<Decision | null>(null);
  const [editing, setEditing] = useState(false);
  const [locked, setLocked] = useState(false); // "you can't edit this one" is showing
  const [shownSteer, setShownSteer] = useState<Steer>(emptySteer);
  const container = useRef<HTMLDivElement>(null);

  // The source of truth for async work; state above only mirrors what's rendered.
  const rowsRef = useRef<Row[]>([]);
  const activeRef = useRef(0);
  const asked = useRef(0);                     // number of the latest request; older answers are dropped
  const past = useRef<FeedLog>({ events: [], shown: [] });             // earlier feeds
  const log = useRef<{ key: string; event: WatchEventIn }[]>([]);      // this feed, one entry per card
  const reachedPids = useRef<number[]>([]);
  const steer = useRef(emptySteer());
  const lastBreak = useRef(0);
  const setsDone = useRef(0);
  const editRequest = useRef<Promise<unknown> | null>(null);

  const show = useCallback((next: Row[]) => {
    rowsRef.current = next;
    setRows(next);
  }, []);

  const body = useCallback((shown: number[]): DeviceBody => ({
    user_id: userId, ranker, n: AHEAD, past: past.current.events, history: past.current.shown,
    events: log.current.map((l) => l.event), shown, last_break_minutes: lastBreak.current, sets_done: setsDone.current,
    daily_cap_minutes: dailyCapMinutes, feed_size: feedSize, steer: steer.current,
  }), [userId, ranker, dailyCapMinutes, feedSize]);

  const persist = useCallback(() => saveLog(userId, ranker, {
    events: [...past.current.events, ...log.current.map((l) => l.event)],
    shown: [...past.current.shown, ...reachedPids.current],
  }), [userId, ranker]);

  /** Ask what comes after the clip on screen, keeping `ahead` already-loaded clips past it. */
  const replan = useCallback(async (ahead: 0 | 1, feedback?: DeviceBody["feedback"]): Promise<string> => {
    const id = ++asked.current;
    const from = activeRef.current;
    // A break card is never kept on its own: it would be left dangling, so it's re-offered by the answer instead.
    const extra = ahead && rowsRef.current[from + 1]?.kind === "video" ? 1 : 0;
    const kept = rowsRef.current.slice(0, from + 1 + extra).filter((r) => r.kind !== "end");
    try {
      const answer = await api.feed({ ...body(pidsOf(kept)), feedback });
      // Every swipe and action asks again, so a superseded answer may be about cards the viewer has already
      // swiped past. Applying it would replace the clip they're on.
      if (id !== asked.current) return answer.message;
      const overTime = answer.status.state === "ended" && answer.status.reason === "time_cap";
      show(merge(rowsRef.current, overTime ? kept.slice(0, from + 1) : kept, answer.items, answer.status, answer.decision));
      setFeedTotal(answer.status.feed_size);
      setRankerState(answer.state);
      setUpNext(answer.decision);
      setSetNumber(answer.status.set_number);
      if (answer.decision) setSeen({ seen: answer.decision.pool.watched, total: answer.decision.pool.total });
      setError(null);
      return answer.message;
    } catch (e) {
      if (id === asked.current) setError(String(e));
      return "";
    }
  }, [body, show]);

  useEffect(() => {
    const { past: earlier, steer: saved } = startFeed(userId, ranker, ranker === "detoks");
    past.current = earlier;
    steer.current = saved;
    replan(0).then(() => setShownSteer(saved));
    const requests = asked;
    return () => { requests.current++; }; // drop answers that arrive after unmount
  }, [userId, ranker, replan]);

  // Track which card is on screen.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const i = Number((e.target as HTMLElement).dataset.index);
        const row = rowsRef.current[i];
        const moved = activeRef.current !== i;
        activeRef.current = i;
        setActive(i);
        if (row?.kind === "break") lastBreak.current = row.minutes; // offered until it's reached
        const reached = pidsOf(rowsRef.current.slice(0, i + 1));
        if (reached.length > reachedPids.current.length) {
          reachedPids.current = reached;
          persist();
        }
        if (moved) replan(1);
      }),
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [rows, replan, persist]);

  const setSteer = useCallback((next: Steer) => {
    steer.current = next;
    setShownSteer(next);
    saveSteer(userId, next);
  }, [userId]);

  const onReport = useCallback((rowKey: string, event: WatchEventIn, when: "action" | "leave") => {
    const i = log.current.findIndex((l) => l.key === rowKey);
    if (i >= 0) log.current.splice(i, 1); // one entry per card; the newest report goes last
    if (i >= 0 && when === "action" && i < steer.current.mix_since) {
      setSteer({ ...steer.current, mix_since: steer.current.mix_since - 1 }); // acting on it after an edit counts again
    }
    log.current.push({ key: rowKey, event });
    persist();
    replan(when === "action" ? 0 : 1);
  }, [persist, replan, setSteer]);

  // The recap covers every watch event: the log is updated synchronously as the last card is left.
  const loadRecap = useCallback(async (): Promise<Recap | null> =>
    api.recap(body(reachedPids.current)).catch(() => null), [body]);

  const onFeedback = useCallback(async (item: FeedItem, kind: FeedbackKind) => {
    setSteer(applyFeedback(steer.current, kind, item.root_id, item.subtopic));
    return replan(0, { pid: item.pid, kind });
  }, [setSteer, replan]);

  const onEdit = useCallback((change: Partial<Steer>) => {
    // A mix set by hand already includes everything learned so far; only what happens from here on adds to it.
    const since = change.mix ? { mix_since: log.current.length, past_since: past.current.events.length } : {};
    setSteer({ ...steer.current, ...change, ...since }); // saved at once; only the request waits
    editRequest.current ??= new Promise((done) => setTimeout(() => {
      editRequest.current = null;
      replan(0).then(done);
    }, EDIT_PAUSE_MS));
    return editRequest.current;
  }, [setSteer, replan]);

  const nextSet = useCallback(() => {
    setsDone.current++;
    replan(0);
  }, [replan]);

  /** "Try Travel for a bit": half of the next set's mix goes to the new topic, and everything else makes room. */
  const tryTopic = useCallback((rootId: number) => {
    const mix = Object.fromEntries((rankerState?.topics ?? []).map((t) => [t.root_id, t.share]));
    onEdit({ mix: setShare(mix, rootId, 0.5, steer.current.pinned), less: {} });
  }, [rankerState, onEdit]);

  const resetTaste = useCallback(async () => {
    clearViewer(userId);
    past.current = { events: [], shown: [] };
    log.current = [];
    steer.current = emptySteer();
    setShownSteer(steer.current);
    await replan(0);
  }, [userId, replan]);

  // Videos reached in this set, counting the one on screen; the whole set once its end card is reached.
  const atEnd = rows[active]?.kind === "end";
  const reached = atEnd ? feedTotal ?? 0
    : rows.slice(0, active + 1).filter((r) => r.kind === "video").length - (setNumber - 1) * (feedTotal ?? 0);

  const activeRow = rows[active];
  const phone = (
    <div className="flex h-full flex-col">
      {label && <div className="px-3 py-2 text-center text-sm font-medium text-mist">{label}</div>}
      {error && <div className="m-3 rounded-xl bg-ember/15 p-3 text-sm text-ember">{error}</div>}
      <div className="relative min-h-0 flex-1">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-ink/90 via-ink/60 via-60% to-transparent px-3 pb-14 pt-3 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <div className="flex items-center gap-3">
          {header}
          <button aria-label="Edit your algorithm" aria-pressed={editing} disabled={!rankerState}
            onClick={() => (ranker === "detoks" ? setEditing((e) => !e) : setLocked((l) => !l))}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-3.5 text-sm font-semibold active:scale-95 ${ranker !== "detoks" ? "bg-ink/60 text-mist" : editing ? "bg-paper text-ink" : "bg-sun text-ink"}`}>
            <Pencil locked={ranker !== "detoks"} className="size-[18px]" />Edit
          </button>
          {feedTotal !== null ? <HorizonProgress current={Math.max(reached, 1)} total={feedTotal} set={setNumber} /> : <div className="flex-1" />}
        </div>
        {locked && (
          <button role="status" onClick={() => setLocked(false)} className="mt-2 w-full rounded-xl bg-ink/90 px-4 py-3 text-left text-sm">
            <b>You can&rsquo;t edit this one.</b> A typical feed decides for you from what you watch. <span className="text-mist">Tap to close.</span>
          </button>
        )}
        {rankerState && <div className="mt-2.5"><YourFeedStrip state={rankerState} held={shownSteer.hold} onOpen={() => setPanelOpen(true)} /></div>}
      </div>
      {panelOpen && rankerState && (
        <YourFeedPanel state={rankerState} onReset={resetTaste} onClose={() => setPanelOpen(false)} />
      )}
      <div ref={container} className="no-scrollbar h-full snap-y snap-mandatory overflow-y-scroll bg-ink">
        {rows.map((row, i) => (
          <div key={row.key} data-index={i} className="h-full w-full snap-start snap-always">
            {row.kind === "video" && (
              <VideoCard item={row.item} active={i === active} muted={muted}
                onToggleMute={() => setMuted((m) => !m)} onReport={(e, when) => onReport(row.key, e, when)}
                loadComments={() => loadComments(userId, row.item.pid)} onComment={(text) => addComment(userId, row.item.pid, text)}
                onFeedback={ranker === "detoks" ? (k) => onFeedback(row.item, k) : undefined} />
            )}
            {row.kind === "break" && <BreakCard message={row.message} />}
            {row.kind === "end" && row.status.reason === "feed_complete" && (
              <SetCard key={setNumber} active={i === active} load={loadRecap} onTry={tryTopic} onNext={nextSet} />
            )}
            {row.kind === "end" && row.status.reason !== "feed_complete" && <EndCard status={row.status} active={i === active} loadRecap={loadRecap} />}
          </div>
        ))}
        {rows.length === 0 && !error && <div className="p-6 text-center text-mist">Loading…</div>}
      </div>
      </div>
    </div>
  );
  const editor = editing && rankerState && (
    <AlgorithmEditor state={rankerState} steer={shownSteer} beside={behindScenes !== undefined} seen={seen} onChange={onEdit} onReset={resetTaste}
      upNext={rows.slice(active + 1).flatMap((r) => (r.kind === "video" ? [r.item] : [])).slice(0, 5)} onClose={() => setEditing(false)} />
  );
  if (behindScenes === undefined) return <div className="relative h-full">{phone}{editor}</div>;
  return (
    <div className="relative flex h-full justify-center lg:gap-8">
      <div className="h-full w-full max-w-md">{phone}</div>
      {editor}
      {behindScenes && (
        <BehindTheScenes ranker={ranker} upNext={upNext} hiddenTopics={rankerState?.blocked ?? []}
          item={activeRow?.kind === "video" ? activeRow.item : undefined}
          decision={activeRow?.kind === "video" ? activeRow.decision : undefined}
          onClose={() => onCloseBehindScenes?.()} />
      )}
    </div>
  );
}

function BreakCard({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-moss to-ink p-8 text-center">
      <span aria-hidden className="size-16 rounded-full bg-sun shadow-[0_0_50px] shadow-sun/50" />
      <div className="text-xl font-semibold">Time for a break?</div>
      <p className="text-paper/85">{message}</p>
      <p className="text-sm text-paper/60">Swipe up to keep watching.</p>
    </div>
  );
}

function EndCard({ status, active, loadRecap }: {
  status: FeedStatus; active: boolean; loadRecap: () => Promise<Recap | null>;
}) {
  const [recap, setRecap] = useState<Recap | null>(null);
  // Runs after the previous card's leave event is queued (React runs effect cleanups before new effects).
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    loadRecap().then((r) => { if (!cancelled) setRecap(r); });
    return () => { cancelled = true; };
  }, [active, loadRecap]);

  return (
    <div className="flex h-full flex-col justify-center gap-4 bg-gradient-to-b from-plum to-ink p-8">
      <div className="text-2xl font-semibold">That&apos;s it for today</div>
      <p className="text-paper/85">{status.message}</p>
      {recap && (
        <div className="space-y-1 text-sm">
          <div>{recap.minutes_watched.toFixed(1)} min · {recap.videos_watched} videos · {recap.shares} shared</div>
          <div className="text-paper/60">Topics</div>
          {Object.entries(recap.minutes_by_category).slice(0, 6).map(([cat, min]) => (
            <div key={cat} className="flex justify-between"><span>{cat}</span><span>{min.toFixed(1)} min</span></div>
          ))}
        </div>
      )}
    </div>
  );
}
