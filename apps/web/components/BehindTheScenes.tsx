"use client";

import type { Candidate, Decision, FeedItem, RankerName } from "@/lib/api";

interface Props {
  ranker: RankerName;
  item?: FeedItem;               // the clip on screen (none on break/end cards)
  decision?: Decision;           // how that clip was chosen
  upNext: Decision | null;       // the latest answer: what comes next unless the viewer changes something
  hiddenTopics: string[];
  onClose: () => void;
}

const label = "font-mono text-[10px] uppercase tracking-[0.12em] text-mist";
const UP_NEXT = 5;

/** Baseline scores are predicted watch seconds; Detoks scores are a weighted sum around 0–2. */
const fmtScore = (ranker: RankerName, s: number) => (ranker === "baseline" ? `${s.toFixed(0)} s` : s.toFixed(2));

/**
 * "Behind the scenes": what the ranker considered and why it picked the clip on screen. Beside the phone on wide
 * screens, a full-screen sheet on phones. Reads only what the API returns: the Decision behind each clip, and the
 * latest one, which Feed asks for again after anything that can change the ranking.
 */
export default function BehindTheScenes({ ranker, item, decision, upNext, hiddenTopics, onClose }: Props) {
  const here = item && decision?.shortlist.find((c) => c.pid === item.pid);
  const batchSize = decision?.shortlist.filter((c) => c.picked).length ?? 0;
  return (
    <section aria-label="Behind the scenes"
      className="fixed inset-0 z-30 overflow-y-auto bg-night px-5 pb-10 pt-5 text-paper lg:static lg:z-auto lg:h-full lg:w-[25rem] lg:shrink-0 lg:border-l lg:border-paper/10 lg:bg-ink">
      <div className="flex items-baseline justify-between">
        <h2 className={label}>Behind the scenes · {ranker === "detoks" ? "Detoks" : "Baseline"}</h2>
        <button onClick={onClose} aria-label="Close" className="text-sm text-mist hover:text-paper">Close</button>
      </div>

      <h3 className={`${label} mt-6`}>This clip</h3>
      {here && decision ? (
        <>
          <p className="mt-2 font-serif text-xl leading-snug">
            Picked #{here.position} of {decision.pool.considered} candidates.
            {here.score_rank > here.position && <> Variety moved it up from #{here.score_rank} by score.</>}
            {here.score_rank < here.position && <> Variety moved it down from #{here.score_rank} by score.</>}
          </p>
          {item!.why && <p className="mt-2 text-sm text-paper/90">{item!.why}</p>}
          <p className="mt-2 text-sm text-mist">
            {batchSize > 1 ? `Chosen together with ${batchSize - 1} other ${batchSize === 2 ? "clip" : "clips"}` : "Chosen"}
            {decision.served_before === 0 ? " at the start of the feed" : ` after you\u2019d seen ${decision.served_before}`}.
            {" "}A like or an edit re-picks everything after this clip; watching, everything after the next one.
          </p>
          <Shortlist ranker={ranker} decision={decision} currentPid={item!.pid} />
        </>
      ) : (
        <p className="mt-2 text-sm text-mist">No clip on screen.</p>
      )}

      <h3 className={`${label} mt-8`}>If it picked now</h3>
      {upNext ? (
        <>
          <Funnel pool={upNext.pool} hiddenTopics={hiddenTopics} ranker={ranker} />
          <ol aria-label="If it picked now" className="mt-3 divide-y divide-paper/10 border-y border-paper/10">
            {upNext.shortlist.slice(0, UP_NEXT).map((c) => (
              <li key={c.pid} className="grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-x-3 py-2">
                <span className="font-mono text-xs tabular-nums text-mist">{c.position}</span>
                <span className="min-w-0"><span className="block truncate text-sm">{c.title}</span>
                  <span className="text-xs text-mist">{c.category}</span></span>
                <span className="text-xs tabular-nums text-mist">{fmtScore(ranker, c.score)}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-stone">Updates after every like, skip and &ldquo;Not for me&rdquo;.</p>
        </>
      ) : (
        <p className="mt-2 text-sm text-mist">Today&rsquo;s feed is done; nothing more will be picked.</p>
      )}
    </section>
  );
}

function Shortlist({ ranker, decision, currentPid }: { ranker: RankerName; decision: Decision; currentPid: number }) {
  const max = Math.max(...decision.shortlist.map((c) => Math.abs(c.score)), 1e-6);
  return (
    <>
      <div className="mt-5 flex items-baseline justify-between">
        <span className={label}>Shortlist</span>
        <span className="flex items-center gap-1.5 text-xs text-mist"><span aria-hidden className="size-1.5 rounded-full bg-sun" />picked</span>
      </div>
      <ol aria-label="Shortlist" className="mt-2 divide-y divide-paper/10 border-y border-paper/10">
        {decision.shortlist.map((c) => <Row key={c.pid} c={c} ranker={ranker} max={max} current={c.pid === currentPid} />)}
      </ol>
      {decision.shortlist.some((c) => c.score_rank !== c.position) && (
        <p className="mt-2 text-xs text-stone">Scores first, then reordered for variety; &ldquo;#10 by score&rdquo; is where a clip stood before that.</p>
      )}
    </>
  );
}

function Row({ c, ranker, max, current }: { c: Candidate; ranker: RankerName; max: number; current: boolean }) {
  const moved = c.score_rank - c.position; // > 0: variety moved it up
  return (
    <li aria-current={current ? "true" : undefined}
      className={`grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-x-3 py-2 ${c.picked ? "" : "opacity-55"} ${current ? "-mx-2 rounded-md bg-paper/[.06] px-2" : ""}`}>
      <span className="font-mono text-xs tabular-nums text-mist">{c.position}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          {c.picked && <span aria-label="picked" className="size-1.5 shrink-0 rounded-full bg-sun" />}
          <span className="truncate text-sm">{c.title}</span>
        </span>
        <span className="text-xs text-mist">
          {c.category}
          {moved > 0 && <span className="text-sage"> · ↑ #{c.score_rank} by score</span>}
          {moved < 0 && <span> · ↓ #{c.score_rank} by score, held back for variety</span>}
          {current && <span className="text-sun"> · On screen</span>}
        </span>
      </span>
      <span className="text-xs tabular-nums text-mist">{fmtScore(ranker, c.score)}</span>
      <span aria-hidden className="col-start-2 col-end-4 mt-1 h-px bg-paper/10">
        <span className={`block h-px ${c.score >= 0 ? "bg-sage" : "bg-ember"}`} style={{ width: `${(Math.abs(c.score) / max) * 100}%` }} />
      </span>
    </li>
  );
}

function Funnel({ pool, hiddenTopics, ranker }: { pool: Decision["pool"]; hiddenTopics: string[]; ranker: RankerName }) {
  const rows: [string, number][] = [
    ["Already seen", pool.watched],
    [`Hidden topics${hiddenTopics.length ? ` (${hiddenTopics.join(", ")})` : ""}`, pool.hidden],
    [ranker === "detoks" ? "Filtered by parent controls" : "Filtered by rules", pool.filtered],
  ];
  return (
    <dl className="mt-2 text-sm">
      <div className="flex justify-between py-1"><dt className="text-mist">In the catalog</dt><dd className="tabular-nums">{pool.total}</dd></div>
      {rows.filter(([, n]) => n > 0).map(([name, n]) => (
        <div key={name} className="flex justify-between py-1"><dt className="text-mist">{name}</dt><dd className="tabular-nums">−{n}</dd></div>
      ))}
      <div className="flex justify-between border-t border-paper/15 py-1"><dt>Candidates</dt><dd className="tabular-nums">{pool.considered}</dd></div>
    </dl>
  );
}
