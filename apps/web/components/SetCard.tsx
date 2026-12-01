"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Recap, SetSummary } from "@/lib/api";

const label = "font-mono text-[10px] uppercase tracking-[0.12em] text-paper/75";
const big = "min-h-12 rounded-2xl border border-paper/25 bg-ink/25 px-4 py-2.5 text-sm font-medium active:scale-[.98]";
const CHANGE = 0.02; // a smaller difference in fit is "about as well"

function duration(seconds: number) {
  const s = Math.round(seconds);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim();
}

/** Compares this set with the next by the ranker's own score. Says what was measured, whichever way it went. */
function outlook(s: SetSummary): string {
  if (s.fit === null || s.next_fit === null) return "";
  const drop = (s.fit - s.next_fit) / s.fit;
  const match = `${Math.round(s.fit * 100)}% match`;
  if (drop > CHANGE) return `They were a ${match}. The next ${s.clips} fit you about ${Math.round(drop * 100)}% less: the best ones come first.`;
  if (drop < -CHANGE) return `They were a ${match}. The next ${s.clips} fit you a little better, after what you did here.`;
  return `They were a ${match}, and the next ${s.clips} fit you about as well.`;
}

interface Props {
  active: boolean;
  load: () => Promise<Recap | null>;
  onTry: (rootId: number) => void;
  onNext: () => void;
}

/**
 * Between sets: what that was, one question at a time (all skippable), and a real choice about going on.
 * Stopping is the primary button. Nothing is scored, and no answer leaves the device.
 */
export default function SetCard({ active, load, onTry, onNext }: Props) {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [question, setQuestion] = useState(0);
  const [feel, setFeel] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const [resting, setResting] = useState(false);

  // Runs after the last clip's watch event is logged (React runs effect cleanups before new effects).
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    load().then((r) => { if (!cancelled) setRecap(r); });
    return () => { cancelled = true; };
  }, [active, load]);

  const s = recap?.set;
  if (!s) return <div className="h-full bg-plum" />;
  if (resting) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-gradient-to-b from-ember/80 to-plum p-8 text-center">
        <span aria-hidden className="size-20 rounded-full bg-sun shadow-[0_0_60px] shadow-sun/60" />
        <p className="font-serif text-4xl">See you later.</p>
        <p className="text-paper/85">What you&rsquo;ve seen is remembered, so nothing repeats when you come back.</p>
        <Link href="/" className="mt-4 text-sm underline underline-offset-4">Choose another algorithm</Link>
      </div>
    );
  }

  const total = s.seconds || 1;
  const questions = [
    <div key="feel">
      <h3 className="text-lg font-semibold">How do you feel?</h3>
      <div role="group" aria-label="How do you feel?" className="mt-3 grid grid-cols-3 gap-2">
        {["Good", "Okay", "Tired"].map((f) => (
          <button key={f} aria-pressed={feel === f} onClick={() => setFeel(f)} className={`${big} ${feel === f ? "border-sun bg-sun/25" : ""}`}>{f}</button>
        ))}
      </div>
      {feel && <p role="status" className="mt-3 text-sm">{feel === "Tired" ? "Then this is a good place to stop." : feel === "Good" ? "Glad to hear it." : "Fair. A break might help, or something different."}</p>}
    </div>,
    s.quiz && (
      <div key="quiz">
        <h3 className="text-lg font-semibold">Which of these did you just watch?</h3>
        <div role="group" aria-label="Which of these did you just watch?" className="mt-3 grid gap-2">
          {s.quiz.options.map((o) => (
            <button key={o.pid} disabled={picked !== null} onClick={() => setPicked(o.pid)}
              className={`${big} text-left ${picked !== null && o.pid === s.quiz!.answer ? "border-sun bg-sun/25" : picked === o.pid ? "opacity-60" : ""}`}>{o.title}</button>
          ))}
        </div>
        {picked !== null && (
          <p role="status" className="mt-3 text-sm">
            {picked === s.quiz.answer ? "Yes. You watched that one." : `You watched “${s.quiz.options.find((o) => o.pid === s.quiz!.answer)!.title}”. Clips blur together fast.`}
          </p>
        )}
      </div>
    ),
    s.top && s.try_topic && (
      <div key="switch">
        <h3 className="text-lg font-semibold">Seen enough {s.top.category}?</h3>
        {tried ? <p role="status" className="mt-3 text-sm">Done. More {s.try_topic.category} in the next set.</p> : (
          <button onClick={() => { setTried(true); onTry(s.try_topic!.root_id); }} className={`${big} mt-3 w-full`}>Try {s.try_topic.category} for a bit</button>
        )}
      </div>
    ),
  ].filter(Boolean);
  const answered = question === 0 ? feel !== null : question === 1 && s.quiz ? picked !== null : tried;

  return (
    <section aria-label={`Set ${s.number} done`} className="no-scrollbar flex h-full flex-col overflow-y-auto bg-gradient-to-b from-[#8a4f45] via-plum to-ink px-6 pb-8 pt-36 text-paper">
      <div className={label}>Set {s.number} done</div>
      <h2 className="mt-1 font-serif text-[2.1rem] leading-[1.1]">{s.clips} clips in {duration(s.seconds)}</h2>
      <p className="mt-2 text-sm leading-relaxed text-paper/90">These were Detoks&rsquo;s best match for you out of {s.catalog}. {outlook(s)}</p>
      <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {s.seconds_by_topic.map((t, i) => <span key={t.root_id} className="bg-paper" style={{ width: `${(t.seconds / total) * 100}%`, opacity: Math.max(0.2, 1 - i * 0.2) }} />)}
      </div>
      <p className="mt-1.5 text-xs text-paper/80">{s.seconds_by_topic.slice(0, 3).map((t) => `${t.category} ${duration(t.seconds)}`).join(" · ")}</p>

      <div className="mt-6 min-h-44 flex-1">
        {questions[question]}
        {question < questions.length - 1 && (
          <button onClick={() => setQuestion((q) => q + 1)} aria-label={answered ? "Next question" : "Skip question"}
            className="mt-3 min-h-11 text-sm text-paper/80 underline underline-offset-4">{answered ? "Next" : "Skip"}</button>
        )}
      </div>

      <button onClick={() => setResting(true)} className="min-h-14 rounded-full bg-sun text-base font-semibold text-ink active:scale-[.98]">Take a break</button>
      <button onClick={onNext} className="mt-2 min-h-12 rounded-full text-sm font-medium text-paper/90">Next {s.clips}</button>
    </section>
  );
}
