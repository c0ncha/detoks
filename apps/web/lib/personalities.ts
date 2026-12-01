import type { RankerName } from "./api";

/** The choices on the first screen. `cover` is the clip behind the tile, if it is among the first its feed would show.
 * Starting tastes live in services/ranker/detoks/users.py. */
export interface Personality { userId: string; ranker: RankerName; name: string; line: string; face: "you" | "typical" | "bob" | "kid" | "george"; cover: number }

export const PERSONALITIES: Personality[] = [
  { userId: "you", ranker: "detoks", name: "Design your own", line: "Start from zero and shape it yourself.", face: "you", cover: 98302 },
  { userId: "you", ranker: "baseline", name: "Typical feed", line: "What other apps show you. No edit button.", face: "typical", cover: 33782 },
  { userId: "bob", ranker: "detoks", name: "Bob", line: "Deep in a gaming loop. Break him out.", face: "bob", cover: 39288 },
  { userId: "katie-kid", ranker: "detoks", name: "Katie's kid", line: "A kid's feed, with parent rules on.", face: "kid", cover: 6312 },
  { userId: "george", ranker: "detoks", name: "George", line: "Sports and things to try with friends.", face: "george", cover: 32503 },
];

export const feedHref = (p: Personality) => `/feed?user=${p.userId}&ranker=${p.ranker}`;
