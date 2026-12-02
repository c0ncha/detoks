// Typed client for the ranker API (services/ranker/detoks/api.py). Keep these types in sync with
// the pydantic models there; FastAPI serves the schema at http://localhost:8000/docs.

// NEXT_PUBLIC_RANKER_URL pins the API (e.g. in deployment). Otherwise the API is assumed to run on the same host
// as the page, so a phone that opens http://<laptop-ip>:3000 talks to http://<laptop-ip>:8000.
export function rankerUrl(): string {
  if (process.env.NEXT_PUBLIC_RANKER_URL) return process.env.NEXT_PUBLIC_RANKER_URL;
  const port = process.env.NEXT_PUBLIC_RANKER_PORT ?? "8000";
  const host = typeof window === "undefined" ? "localhost" : window.location.hostname;
  return `http://${host}:${port}`;
}

export type RankerName = "baseline" | "detoks";

export interface Persona {
  user_id: string;
  display_name: string;
  description: string;
  parent_controls: boolean;
}

export interface FeedItem {
  pid: number;
  clip_url: string;
  title: string;
  root_id: number;
  category: string;
  subtopic: string; // from the clip labels; "" if there are none
  duration: number;
  score: number;
  reasons: Record<string, number>;
  why: string; // one plain-language sentence for "Why this"
  limit_note: string; // Detoks harm limits: why a flagged clip is rare, or that one was held back here; "" if neither
  harm: Record<string, number>;
  flagged: boolean;
}

export interface FeedStatus {
  state: "ok" | "break" | "ended";
  reason: string;
  message: string;
  minutes_watched: number;
  served: number;
  feed_size: number | null;
  cap_minutes: number | null;
  set_number: number;
}

export interface Recap {
  ranker: string;
  user: string;
  minutes_watched: number;
  videos_served: number;
  videos_watched: number;
  likes: number;
  shares: number;
  comments: number;
  topic_entropy_bits: number;
  top_category_share: number;
  flagged_served: number;
  flagged_rate: number;
  minutes_by_category: Record<string, number>;
  set: SetSummary | null; // the set just finished; null on endless feeds
}

interface TopicRef { root_id: number; category: string }
export interface SetSummary {
  number: number;
  clips: number;
  seconds: number;
  catalog: number;
  seconds_by_topic: (TopicRef & { seconds: number })[];
  fit: number | null;       // how well this set matched, 0 to 1 ...
  next_fit: number | null;  // ... and the next one, by the same score at the same moment
  top: TopicRef | null;
  try_topic: TopicRef | null;
  quiz: { answer: number; options: { pid: number; title: string }[] } | null;
}

/** Points of the feed one action is worth to its topic, per "learn from" setting (GET /signals). */
export type Worth = { learn_from: number; hold: boolean; watched: number; liked: number; commented: number; shared: number };
export type Signals = Record<RankerName, Worth[]>;

export type FeedbackKind = "less" | "undo_less" | "none" | "undo_none" | "none_sub" | "undo_none_sub";

export interface RankerState {
  ranker: string;
  topics: { root_id: number; category: string; share: number; watched_seconds: number }[]; // strongest first; shares sum to 1
  less: string[];
  blocked: string[];
  banned: { root_id: number; category: string }[]; // `blocked` with ids
  rules: { words: string; hides: number }[];
  last_change: string; // e.g. "Liked Food → more Food"
}

/** Where every catalog clip stood for one decision; each clip counts once, in this order. */
export interface Pool {
  total: number;
  hidden: number;     // in topics the viewer hid ("No videos like this")
  watched: number;    // already shown, in this feed or an earlier one
  filtered: number;   // removed by the ranker's own rules (Detoks parent controls)
  considered: number; // what the ranker scored
}

export interface Candidate {
  pid: number;
  title: string;
  category: string;
  score: number;
  reasons: Record<string, number>;
  position: number;   // 1-based place in the final order
  score_rank: number; // 1-based place by raw score; differs when a rerank (variety) moved it
  picked: boolean;
}

/** What the ranker considered for one answer. */
export interface Decision {
  pool: Pool;
  shortlist: Candidate[]; // the picks, then the best runner-ups
  served_before: number;
}

/** How the viewer steers their feed. Baseline ignores it (a typical feed can't be edited). */
export interface Steer {
  less: Record<number, number>;        // root_id -> times "Show less" was pressed
  blocked: number[];
  blocked_subtopics: string[];
  mix: Record<number, number> | null;  // topic shares set by hand
  mix_since: number;                   // events of this feed already reflected in `mix`
  past_since: number;                  // the same for earlier feeds' events
  variety: number;                     // 0 = stick to what I like, 1 = surprise me
  hold: boolean;                       // learn from "what I set": nothing I do moves the mix
  pinned: number[];                    // topics set by hand; used only here, to keep them put while others change
  learn_from: number;                  // otherwise: 0 = what I like and send, 1 = what I watch
  rules: string[];                     // words or phrases to keep out
}

/** Everything the API needs to know about a viewer; mirrors DeviceIn in services/ranker/detoks/device.py. */
export interface DeviceBody {
  user_id: string;
  ranker: RankerName;
  n: number;
  past: WatchEventIn[];    // earlier feeds
  history: number[];       // clips shown in earlier feeds
  events: WatchEventIn[];  // this feed
  shown: number[];         // this feed: the clips to keep. Anything left out can be picked again
  last_break_minutes: number;
  sets_done: number;       // sets finished and gone on from
  daily_cap_minutes?: number;
  feed_size?: number;
  steer: Steer;
  feedback?: { pid: number; kind: FeedbackKind };
}

export interface FeedAnswer {
  items: FeedItem[];
  status: FeedStatus;
  decision: Decision | null;
  state: RankerState;
  message: string; // confirms the feedback button just pressed
}

export interface WatchEventIn {
  pid: number;
  watch_seconds: number;
  liked?: boolean;
  shared?: boolean;
  commented?: boolean;
  hated?: boolean;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${rankerUrl()}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${path} -> ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  personas: () => call<Persona[]>("/personas"),
  feed: (body: DeviceBody) => call<FeedAnswer>("/feed", { method: "POST", body: JSON.stringify(body) }),
  ruleMatches: (words: string) => call<{ words: string; hides: number }>(`/rules/matches?words=${encodeURIComponent(words)}`),
  signals: () => call<Signals>("/signals"),
  recap: (body: DeviceBody) => call<Recap>("/recap", { method: "POST", body: JSON.stringify(body) }),
};
