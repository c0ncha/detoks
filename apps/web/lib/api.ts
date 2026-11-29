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
  category: string;
  duration: number;
  score: number;
  reasons: Record<string, number>;
  why: string; // one plain-language sentence for "Why this"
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
}

export type FeedbackKind = "less" | "undo_less" | "none" | "undo_none";

export interface RankerState {
  ranker: string;
  topics: { root_id: number; category: string; share: number }[]; // strongest first; shares sum to 1
  less: string[];
  blocked: string[];
  last_change: string; // e.g. "Liked Food → more Food"
}

/** Where every catalog clip stood for one decision; each clip counts once, in this order. */
export interface Pool {
  total: number;
  hidden: number;     // in topics the viewer hid ("No videos like this")
  watched: number;    // already served this session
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

/** What the ranker considered for one batch (from /next) or would pick right now (from /preview). */
export interface Decision {
  pool: Pool;
  shortlist: Candidate[]; // the picks, then the best runner-ups
  served_before: number;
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
  createSession: (body: { user_id: string; ranker: RankerName; daily_cap_minutes?: number; feed_size?: number }) =>
    call<{ session_id: string }>("/sessions", { method: "POST", body: JSON.stringify(body) }),
  next: (sessionId: string, n = 5) =>
    call<{ items: FeedItem[]; status: FeedStatus; decision: Decision | null }>(`/sessions/${sessionId}/next?n=${n}`),
  preview: (sessionId: string, n = 5) => call<Decision | null>(`/sessions/${sessionId}/preview?n=${n}`),
  event: (sessionId: string, e: WatchEventIn) =>
    call<FeedStatus>(`/sessions/${sessionId}/events`, { method: "POST", body: JSON.stringify(e) }),
  recap: (sessionId: string) => call<Recap>(`/sessions/${sessionId}/recap`),
  state: (sessionId: string) => call<RankerState>(`/sessions/${sessionId}/state`),
  feedback: (sessionId: string, pid: number, kind: FeedbackKind) =>
    call<{ kind: FeedbackKind; category: string; message: string }>(`/sessions/${sessionId}/feedback`, {
      method: "POST", body: JSON.stringify({ pid, kind }),
    }),
  resetTaste: (userId: string) => call<{ ok: boolean }>(`/users/${userId}/taste`, { method: "DELETE" }),
};
