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
export interface Viewer { steer: Steer; feeds: Partial<Record<RankerName, FeedLog>> }

const key = (userId: string) => `detoks.viewer.v1.${userId}`;
export const emptySteer = (): Steer => ({ less: {}, blocked: [], mix: null, mix_since: 0 });
const emptyLog = (): FeedLog => ({ events: [], shown: [] });

export function loadViewer(userId: string): Viewer {
  try {
    const v = JSON.parse(localStorage.getItem(key(userId)) ?? "") as Viewer;
    return { steer: { ...emptySteer(), ...v.steer }, feeds: v.feeds ?? {} };
  } catch {
    return { steer: emptySteer(), feeds: {} }; // nothing saved yet, or storage is unavailable or corrupted
  }
}

function update(userId: string, change: (v: Viewer) => void) {
  const v = loadViewer(userId); // re-read: compare mode has two feeds writing to the same record
  change(v);
  try { localStorage.setItem(key(userId), JSON.stringify(v)); } catch { /* private mode: the profile lasts this visit */ }
}

export function loadLog(userId: string, ranker: RankerName): FeedLog {
  return loadViewer(userId).feeds[ranker] ?? emptyLog();
}

export function saveLog(userId: string, ranker: RankerName, log: FeedLog) {
  update(userId, (v) => {
    v.feeds[ranker] = { events: log.events.slice(-MAX_EVENTS), shown: log.shown.slice(-MAX_HISTORY) };
  });
}

export const saveSteer = (userId: string, steer: Steer) => update(userId, (v) => { v.steer = steer; });

export function clearViewer(userId: string) {
  try { localStorage.removeItem(key(userId)); } catch { /* nothing was stored */ }
}

/** The steering that results from a feedback button on a topic. */
export function applyFeedback(s: Steer, kind: FeedbackKind, rootId: number): Steer {
  const less = s.less[rootId] ?? 0;
  switch (kind) {
    case "less": return { ...s, less: { ...s.less, [rootId]: less + 1 } };
    case "undo_less": return { ...s, less: { ...s.less, [rootId]: Math.max(0, less - 1) } };
    case "none": return { ...s, blocked: [...s.blocked.filter((r) => r !== rootId), rootId] };
    case "undo_none": return { ...s, blocked: s.blocked.filter((r) => r !== rootId) };
  }
}
