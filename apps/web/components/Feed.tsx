"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Decision, type FeedbackKind, type FeedItem, type FeedStatus, type RankerName, type RankerState, type Recap, type WatchEventIn } from "@/lib/api";
import BehindTheScenes from "./BehindTheScenes";
import HorizonProgress from "./HorizonProgress";
import VideoCard from "./VideoCard";
import { YourFeedPanel, YourFeedStrip } from "./YourFeed";

type Row =
  | { kind: "video"; key: string; item: FeedItem; decision?: Decision }
  | { kind: "break"; key: string; message: string }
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

const BATCH = 5;

/**
 * A vertical swipe feed bound to one ranker session. The server decides what comes next and whether the feed
 * continues (ok), pauses for a break card (break) or stops (ended); this component only renders that and reports
 * watch events. New card types (e.g. a challenge prompt) go in `Row` and the render switch below.
 */
export default function Feed({ userId, ranker, label, dailyCapMinutes, feedSize, header, behindScenes, onCloseBehindScenes }: Props) {
  // Parents remount Feed (via `key`) to start a new session; see FeedPage/ComparePage.
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedTotal, setFeedTotal] = useState<number | null>(null); // finite feeds only
  const [rankerState, setRankerState] = useState<RankerState | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [preview, setPreview] = useState<Decision | null>(null);
  const showInsight = useRef(false);
  const session = useRef<string | null>(null);
  const rowCount = useRef(0);
  const loading = useRef(false);
  const ended = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const pendingEvents = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => { rowCount.current = rows.length; }, [rows.length]);

  const endFeed = useCallback((sid: string, status: FeedStatus, afterIndex?: number) => {
    ended.current = true;
    setRows((prev) => {
      const kept = afterIndex === undefined ? prev : prev.slice(0, afterIndex + 1);
      return [...kept.filter((r) => r.kind !== "end"), { kind: "end", key: `end-${sid}`, status }];
    });
  }, []);

  // The recap must include every watch event, so it waits for the ones still in flight.
  const loadRecap = useCallback(async (): Promise<Recap | null> => {
    const sid = session.current;
    if (!sid) return null;
    await pendingEvents.current;
    return api.recap(sid).catch(() => null);
  }, []);

  // Re-read what the ranker believes (and, with Behind the scenes open, what it would pick now).
  // Called after anything that can change it: new batches, events, feedback, reset.
  const refreshState = useCallback(async () => {
    const sid = session.current;
    if (!sid) return;
    const [state, next] = await Promise.all([
      api.state(sid).catch(() => null),
      showInsight.current ? api.preview(sid).catch(() => null) : Promise.resolve(undefined),
    ]);
    setRankerState(state);
    if (next !== undefined) setPreview(next);
  }, []);

  useEffect(() => {
    showInsight.current = !!behindScenes;
    if (behindScenes) refreshState();
  }, [behindScenes, refreshState]);

  const loadMore = useCallback(async () => {
    const sid = session.current;
    if (!sid || loading.current || ended.current) return;
    loading.current = true;
    try {
      const { items, status, decision } = await api.next(sid, BATCH);
      setFeedTotal(status.feed_size);
      if (status.state === "ended" || items.length === 0) {
        endFeed(sid, status);
        return;
      }
      setRows((prev) => [
        ...prev,
        ...(status.state === "break" ? [{ kind: "break" as const, key: `break-${prev.length}`, message: status.message }] : []),
        ...items.map((item) => ({ kind: "video" as const, key: `v-${item.pid}-${prev.length}`, item, decision: decision ?? undefined })),
      ]);
      if (showInsight.current) refreshState(); // serving a batch changes what's left to pick
    } catch (e) {
      setError(String(e));
    } finally {
      loading.current = false;
    }
  }, [endFeed, refreshState]);

  useEffect(() => {
    let cancelled = false;
    api.createSession({ user_id: userId, ranker, daily_cap_minutes: dailyCapMinutes, feed_size: feedSize })
      .then((r) => {
        if (cancelled) return;
        session.current = r.session_id;
        return loadMore().then(refreshState);
      })
      .catch((e) => setError(String(e)));
    return () => { cancelled = true; };
  }, [userId, ranker, dailyCapMinutes, feedSize, loadMore, refreshState]);

  // Track which card is on screen, and prefetch when the user is two cards from the end.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const i = Number((e.target as HTMLElement).dataset.index);
        setActive(i);
        if (i >= rowCount.current - 2) loadMore();
      }),
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [rows, loadMore]);

  const onLeave = useCallback(async (index: number, e: WatchEventIn) => {
    const sid = session.current;
    if (!sid) return;
    const sent = api.event(sid, e).catch(() => null);
    pendingEvents.current = pendingEvents.current.then(() => sent);
    const status = await sent;
    refreshState();
    // A user-set time cap can end the feed mid-batch: drop the unwatched cards that were already loaded.
    if (status?.state === "ended" && !ended.current) endFeed(sid, status, index);
  }, [endFeed, refreshState]);

  // Videos reached so far, counting the one on screen; the whole day once the end card is reached.
  const atEnd = rows[active]?.kind === "end";
  const reached = atEnd ? feedTotal ?? 0 : rows.slice(0, active + 1).filter((r) => r.kind === "video").length;

  const onFeedback = useCallback(async (index: number, item: FeedItem, kind: FeedbackKind) => {
    const sid = session.current;
    if (!sid) return "";
    const res = await api.feedback(sid, item.pid, kind);
    // Already-loaded cards of a blocked topic are dropped too; the server excludes it from now on.
    if (kind === "none") {
      setRows((prev) => prev.filter((r, i) => i <= index || r.kind !== "video" || r.item.category !== item.category));
    }
    refreshState();
    return res.message;
  }, [refreshState]);

  const resetTaste = useCallback(async () => {
    await api.resetTaste(userId);
    refreshState();
  }, [userId, refreshState]);

  const activeRow = rows[active];
  const phone = (
    <div className="flex h-full flex-col">
      {label && <div className="px-3 py-2 text-center text-sm font-medium text-mist">{label}</div>}
      {error && <div className="m-3 rounded-xl bg-ember/15 p-3 text-sm text-ember">{error}</div>}
      <div className="relative min-h-0 flex-1">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-ink/75 via-ink/30 to-transparent px-3 pb-10 pt-3 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <div className="flex items-center gap-3">
          {header}
          {feedTotal !== null ? <HorizonProgress current={Math.max(reached, 1)} total={feedTotal} /> : <div className="flex-1" />}
        </div>
        {rankerState && <div className="mt-2.5"><YourFeedStrip state={rankerState} onOpen={() => setPanelOpen(true)} /></div>}
      </div>
      {panelOpen && rankerState && (
        <YourFeedPanel state={rankerState} onReset={resetTaste} onClose={() => setPanelOpen(false)} />
      )}
      <div ref={container} className="no-scrollbar h-full snap-y snap-mandatory overflow-y-scroll bg-ink">
        {rows.map((row, i) => (
          <div key={row.key} data-index={i} className="h-full w-full snap-start snap-always">
            {row.kind === "video" && (
              <VideoCard item={row.item} active={i === active} muted={muted}
                onToggleMute={() => setMuted((m) => !m)} onLeave={(e) => onLeave(i, e)}
                onFeedback={(k) => onFeedback(i, row.item, k)} />
            )}
            {row.kind === "break" && <BreakCard message={row.message} />}
            {row.kind === "end" && <EndCard status={row.status} active={i === active} loadRecap={loadRecap} />}
          </div>
        ))}
        {rows.length === 0 && !error && <div className="p-6 text-center text-mist">Loading…</div>}
      </div>
      </div>
    </div>
  );
  if (behindScenes === undefined) return phone;
  return (
    <div className="flex h-full justify-center lg:gap-8">
      <div className="h-full w-full max-w-md">{phone}</div>
      {behindScenes && (
        <BehindTheScenes ranker={ranker} preview={preview} hiddenTopics={rankerState?.blocked ?? []}
          item={activeRow?.kind === "video" ? activeRow.item : undefined}
          decision={activeRow?.kind === "video" ? activeRow.decision : undefined}
          onClose={() => onCloseBehindScenes?.()} />
      )}
    </div>
  );
}

function BreakCard({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-emerald-950 p-8 text-center text-white">
      <div className="text-4xl">🌿</div>
      <div className="text-xl font-semibold">Time for a break?</div>
      <p className="text-white/80">{message}</p>
      <p className="text-sm text-white/50">Swipe up to keep watching.</p>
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
    <div className="flex h-full flex-col justify-center gap-4 bg-indigo-950 p-8 text-white">
      <div className="text-2xl font-semibold">That&apos;s it for today</div>
      <p className="text-white/80">{status.message}</p>
      {recap && (
        <div className="space-y-1 text-sm">
          <div>{recap.minutes_watched.toFixed(1)} min · {recap.videos_watched} videos · {recap.shares} shared</div>
          <div className="text-white/60">Topics</div>
          {Object.entries(recap.minutes_by_category).slice(0, 6).map(([cat, min]) => (
            <div key={cat} className="flex justify-between"><span>{cat}</span><span>{min.toFixed(1)} min</span></div>
          ))}
        </div>
      )}
    </div>
  );
}
