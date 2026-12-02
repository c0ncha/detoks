"use client";

import { useEffect, useRef, useState } from "react";
import type { FeedbackKind, FeedItem, WatchEventIn } from "@/lib/api";
import CommentSheet from "./CommentSheet";
import { Comment, Heart, Info, NotForMe, Send, Sound } from "./icons";
import NotForMeSheet from "./NotForMeSheet";

const DOUBLE_TAP_MS = 250;

interface Props {
  item: FeedItem;
  active: boolean;
  muted: boolean;
  onToggleMute: () => void;
  // Everything that has happened on this card so far. Called on each action ("action", so a like takes effect before
  // the viewer swipes) and when they leave ("leave"). Each call replaces the card's previous report.
  onReport: (e: WatchEventIn, when: "action" | "leave") => void;
  // "Not for me" feedback on this video's topic; resolves to the confirmation message. Absent = can't be steered.
  // Private comments on this clip; `onComment` saves one on the device and returns them all.
  loadComments: () => string[];
  onComment: (text: string) => string[];
  onFeedback?: (kind: FeedbackKind) => Promise<string>;
}

/** One full-height clip. Plays while active; reports actions as they happen and watch time when the user swipes away. */
export default function VideoCard({ item, active, muted, onToggleMute, onReport, loadComments, onComment, onFeedback }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const watched = useRef(0);       // seconds played on this card (loops and return visits count)
  const lastTime = useRef(0);
  const [liked, setLiked] = useState(false);
  const [shared, setShared] = useState(false);
  const [showWhy, setShowWhy] = useState(false);
  const [showNotForMe, setShowNotForMe] = useState(false);
  const [comments, setComments] = useState<string[] | null>(null); // the sheet is open when not null
  const [commented, setCommented] = useState(false);
  const actions = useRef({ liked: false, shared: false, commented: false });
  const onReportRef = useRef(onReport);
  useEffect(() => { onReportRef.current = onReport; });
  const report = (when: "action" | "leave") => onReportRef.current({
    pid: item.pid, watch_seconds: Math.round(watched.current * 10) / 10, ...actions.current,
  }, when);
  const reportRef = useRef(report);
  useEffect(() => { reportRef.current = report; });

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const a = actions.current; // mutated in place by act(), never replaced
    if (active) {
      const from = watched.current;
      lastTime.current = v.currentTime;
      v.play().catch(() => {});
      return () => {
        v.pause();
        // Below 0.3 s with no action is almost always React StrictMode's dev-only double effect, not a real view.
        if (watched.current - from < 0.3 && !a.liked && !a.shared && !a.commented) return;
        reportRef.current("leave");
      };
    }
  }, [active, item.pid]);

  const onTimeUpdate = () => {
    const v = ref.current;
    if (!v || !active) return;
    const dt = v.currentTime - lastTime.current;
    if (dt > 0 && dt < 1.5) watched.current += dt; // ignore seeks and the jump back on loop
    lastTime.current = v.currentTime;
  };

  // Single tap pauses/plays; a second tap within DOUBLE_TAP_MS turns it into a like instead.
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [paused, setPaused] = useState(false);
  const [burst, setBurst] = useState(0);
  const onVideoClick = () => {
    if (tapTimer.current) return;
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      const v = ref.current;
      if (!v) return;
      if (v.paused) { v.play().catch(() => {}); setPaused(false); } else { v.pause(); setPaused(true); }
    }, DOUBLE_TAP_MS);
  };
  const onVideoDoubleClick = () => {
    if (tapTimer.current) { clearTimeout(tapTimer.current); tapTimer.current = null; }
    act("liked", true, setLiked);
    setBurst((b) => b + 1);
  };

  const act = (key: "liked" | "shared" | "commented", on: boolean, set: (b: boolean) => void) => {
    if (actions.current[key] === on) return;
    actions.current[key] = on;
    set(on);
    report("action");
  };
  const toggle = (key: "liked" | "shared", set: (b: boolean) => void) => act(key, !actions.current[key], set);

  return (
    <div className="relative h-full w-full overflow-hidden bg-ink">
      <video
        ref={ref}
        src={item.clip_url}
        className="h-full w-full object-cover"
        loop
        playsInline
        muted={muted}
        preload={active ? "auto" : "metadata"}
        onTimeUpdate={onTimeUpdate}
        onClick={onVideoClick}
        onDoubleClick={onVideoDoubleClick}
      />

      {burst > 0 && (
        <Heart key={burst} filled className="pointer-events-none absolute left-1/2 top-1/2 size-24 -translate-x-1/2 -translate-y-1/2 animate-[like-burst_700ms_ease-out_forwards] text-ember [filter:drop-shadow(0_2px_8px_rgba(15,17,16,.55))]" />
      )}
      {paused && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="size-16 rounded-full bg-paper/20 backdrop-blur-sm" aria-label="Paused" />
        </div>
      )}

      {/* Caption: bottom-left, two lines max */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 via-ink/40 to-transparent px-4 pb-6 pr-20 pt-16 text-paper [text-shadow:0_1px_2px_rgba(0,0,0,.5)]">
        <span aria-label={`Topic: ${item.category}`}
          className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-paper/25 bg-ink/30 px-2.5 py-0.5 text-xs font-medium text-paper backdrop-blur-sm">
          <span aria-hidden className="size-1.5 rounded-full bg-sun" />
          {item.category}
        </span>
        {item.subtopic && <span aria-label={`Subtopic: ${item.subtopic}`} className="ml-2 text-xs text-paper/80">{item.subtopic}</span>}
        <p className="line-clamp-2 text-[15px] font-medium leading-snug">{item.title}</p>
        {item.flagged && (
          <div className="mt-2 inline-block rounded-full bg-ochre/90 px-2.5 py-0.5 text-xs font-medium text-ink">
            Sensitive: {Object.entries(item.harm).filter(([, s]) => s >= 0.5).map(([l]) => l.replace("_", " ")).join(", ")}
          </div>
        )}
      </div>

      {/* Right rail: no public counts */}
      <div className="absolute bottom-24 right-2 flex flex-col items-center gap-5 text-paper [filter:drop-shadow(0_1px_2px_rgba(0,0,0,.5))]">
        <RailButton label="Like" pressed={liked} onClick={() => toggle("liked", setLiked)}>
          <Heart filled={liked} className={liked ? "text-ember" : ""} />
        </RailButton>
        <RailButton label="Comment" pressed={commented} onClick={() => setComments(loadComments())}>
          <Comment filled={commented} className={commented ? "text-sun" : ""} />
        </RailButton>
        <RailButton label="Send to a friend" pressed={shared} onClick={() => toggle("shared", setShared)}>
          <Send filled={shared} className={shared ? "text-sage" : ""} />
        </RailButton>
        <RailButton label="Why this" onClick={() => setShowWhy(true)}>
          <Info />
        </RailButton>
        {onFeedback && (
          <RailButton label="Not for me" onClick={() => setShowNotForMe(true)}>
            <NotForMe />
          </RailButton>
        )}
        <RailButton label={muted ? "Unmute" : "Mute"} onClick={onToggleMute}>
          <Sound filled={!muted} />
        </RailButton>
      </div>

      {comments && (
        <CommentSheet comments={comments} onClose={() => setComments(null)}
          onPost={(text) => { setComments(onComment(text)); act("commented", true, setCommented); }} />
      )}
      {showWhy && <WhySheet item={item} onClose={() => setShowWhy(false)} />}
      {showNotForMe && onFeedback && <NotForMeSheet item={item} onChoose={onFeedback} onClose={() => setShowNotForMe(false)} />}
    </div>
  );
}

function RailButton({ label, pressed, onClick, children }: {
  label: string; pressed?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button aria-label={label} aria-pressed={pressed} onClick={onClick}
      className="grid size-11 place-items-center rounded-full transition-transform active:scale-90">
      {children}
    </button>
  );
}

const TERM_LABELS: Record<string, string> = {
  predicted_watch_seconds: "Predicted seconds you'll watch",
  relevance: "Matches what you're into",
  quality: "People share and discuss it",
  harm_penalty: "Sensitive-content penalty",
  passive_fatigue: "You've been on autopilot with this topic",
};

/** Placeholder for design step 4 (plain-language reasons + controls). Shows the ranker's score terms. */
const NO_EFFECT = 0.005; // contributions smaller than this are reported as "no effect"

/**
 * Why this video: the ranker's plain-language reason first, then how the score adds up as diverging
 * bars from a centre axis (boosts right in sage, penalties left in ember), labelled at the bar ends.
 */
function WhySheet({ item, onClose }: { item: FeedItem; onClose: () => void }) {
  const terms = Object.entries(item.reasons).filter(([k]) => !k.startsWith("rerank."));
  const moved = terms.filter(([, v]) => Math.abs(v) >= NO_EFFECT);
  const idle = terms.length - moved.length;
  const max = Math.max(...moved.map(([, v]) => Math.abs(v)), 1e-6);
  return (
    <div className="absolute inset-0 z-20 flex items-end bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-label="Why this video" onClick={(e) => e.stopPropagation()}
        className="w-full rounded-t-3xl bg-night px-5 pb-8 pt-3 text-paper">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-mist/40" />
        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-mist">Why this video</div>
        <p className="mt-1 font-serif text-2xl leading-snug">{item.why}</p>
        {item.limit_note && (
          <p aria-label="Harm limit" className="mt-3 border-l-2 border-ochre pl-3 text-sm leading-snug text-paper/85">{item.limit_note}</p>
        )}

        <div className="mt-6 flex justify-between border-b border-paper/15 pb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-mist">
          <span>← lowers it</span><span>How the score adds up</span><span>raises it →</span>
        </div>
        <ul className="divide-y divide-paper/10">
          {moved.map(([k, v]) => {
            const w = `${(Math.abs(v) / max) * 42}%`; // < 50% leaves room for the end label
            return (
              <li key={k} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>{TERM_LABELS[k] ?? k}</span>
                  <span className="font-mono text-[11px] text-mist/70">{k}</span>
                </div>
                <div className="relative mt-1.5 h-2">
                  <span aria-hidden className="absolute inset-y-[-3px] left-1/2 w-px bg-paper/30" />
                  <span aria-hidden className={`absolute inset-y-0 ${v >= 0 ? "left-1/2 bg-sage" : "right-1/2 bg-ember"}`} style={{ width: w }} />
                  <span className={`absolute -top-0.5 font-mono text-[11px] tabular-nums ${v >= 0 ? "text-sage" : "text-ember"}`}
                    style={v >= 0 ? { left: `calc(50% + ${w} + 6px)` } : { right: `calc(50% + ${w} + 6px)` }}>
                    {v >= 0 ? "+" : "−"}{Math.abs(v).toFixed(2)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        {idle > 0 && (
          <p className="border-t border-paper/10 pt-2.5 text-sm text-mist">
            {idle} other factor{idle === 1 ? "" : "s"} had no effect
          </p>
        )}
        <button onClick={onClose} className="mt-6 w-full rounded-full bg-paper/10 py-3 text-sm font-medium">Close</button>
      </div>
    </div>
  );
}
