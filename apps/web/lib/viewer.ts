/**
 * The viewer's profile, kept on this device and nowhere else. The API stores nothing: every request carries this
 * (services/ranker/detoks/device.py), so visitors can't affect each other and a viewer can see, keep or erase
 * everything the algorithm knows about them.
 *
 * One record per starting point (Bob, George, …). Each ranker has its own log, so compare mode stays fair.
 */
import type { FeedbackKind, RankerName, Steer, WatchEventIn } from "./api";

const MAX_EVENTS = 400;
const MAX_HISTORY = 2000;

export interface FeedLog { events: WatchEventIn[]; shown: number[] } // oldest first
export interface Viewer { steer: Steer; feeds: Partial<Record<RankerName, FeedLog>>; comments?: Record<number, string[]> }

const key = (userId: string) => `detoks.viewer.v1.${userId}`;
export const emptySteer = (): Steer => ({
  less: {}, blocked: [], blocked_subtopics: [], mix: null, mix_since: 0, past_since: 0, variety: 0.5, hold: false, pinned: [], learn_from: 0, rules: [],
});
const emptyLog = (): FeedLog => ({ events: [], shown: [] });

export function loadViewer(userId: string): Viewer {
  try {
    const v = JSON.parse(localStorage.getItem(key(userId)) ?? "") as Viewer;
    return { steer: { ...emptySteer(), ...v.steer }, feeds: v.feeds ?? {}, comments: v.comments ?? {} };
  } catch {
    return { steer: emptySteer(), feeds: {} }; // nothing saved yet, or storage is unavailable or corrupted
  }
}

function update(userId: string, change: (v: Viewer) => void) {
  const v = loadViewer(userId); // re-read: compare mode has two feeds writing to the same record
  change(v);
  try { localStorage.setItem(key(userId), JSON.stringify(v)); } catch { /* private mode: the profile lasts this visit */ }
}

/**
 * Start a new feed: everything stored becomes the past. Old entries beyond the limits are dropped here (and only
 * here, so positions can't shift mid-feed), and an edited mix keeps teaching from where it was set.
 */
export function startFeed(userId: string, ranker: RankerName, steerable: boolean): { past: FeedLog; steer: Steer } {
  const v = loadViewer(userId);
  const log = v.feeds[ranker] ?? emptyLog();
  const dropped = Math.max(0, log.events.length - MAX_EVENTS);
  const past = { events: log.events.slice(dropped), shown: log.shown.slice(-MAX_HISTORY) };
  if (!steerable) return { past, steer: v.steer };
  const steer = { ...v.steer, past_since: Math.max(0, v.steer.past_since + v.steer.mix_since - dropped), mix_since: 0 };
  update(userId, (x) => { x.steer = steer; x.feeds[ranker] = past; });
  return { past, steer };
}

export function saveLog(userId: string, ranker: RankerName, log: FeedLog) {
  update(userId, (v) => {
    v.feeds[ranker] = { events: log.events, shown: log.shown };
  });
}

export const saveSteer = (userId: string, steer: Steer) => update(userId, (v) => { v.steer = steer; });

export function clearViewer(userId: string) {
  try { localStorage.removeItem(key(userId)); } catch { /* nothing was stored */ }
}

/** Comments are private notes: they never leave the device (the API only hears that there was one). */
export const loadComments = (userId: string, pid: number): string[] => loadViewer(userId).comments?.[pid] ?? [];
export function addComment(userId: string, pid: number, text: string): string[] {
  update(userId, (v) => { v.comments = { ...v.comments, [pid]: [...(v.comments?.[pid] ?? []), text] }; });
  return loadComments(userId, pid);
}

/** The steering that results from a feedback button on a clip's topic or subtopic. */
export function applyFeedback(s: Steer, kind: FeedbackKind, rootId: number, subtopic = ""): Steer {
  const less = s.less[rootId] ?? 0;
  switch (kind) {
    case "less": return { ...s, less: { ...s.less, [rootId]: less + 1 } };
    case "undo_less": return { ...s, less: { ...s.less, [rootId]: Math.max(0, less - 1) } };
    case "none": return { ...s, blocked: [...s.blocked.filter((r) => r !== rootId), rootId] };
    case "none_sub": return { ...s, blocked_subtopics: [...s.blocked_subtopics.filter((t) => t !== subtopic), subtopic] };
    case "undo_none_sub": return { ...s, blocked_subtopics: s.blocked_subtopics.filter((t) => t !== subtopic) };
    case "undo_none": return { ...s, blocked: s.blocked.filter((r) => r !== rootId) };
  }
}
