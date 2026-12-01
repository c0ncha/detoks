"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, rankerUrl, type FeedItem } from "@/lib/api";
import { feedHref, PERSONALITIES, type Personality } from "@/lib/personalities";
import { emptySteer } from "@/lib/viewer";
import Face from "./Face";

const COVER_POOL = 10; // how many of a feed's first clips its cover may come from

/** The first screen: pick an algorithm and you're scrolling. Each choice plays a clip from its own feed. */
export default function Landing() {
  const [clips, setClips] = useState<Record<string, FeedItem>>({});
  const [error, setError] = useState(false);

  useEffect(() => {
    PERSONALITIES.forEach((p) => {
      api.feed({ user_id: p.userId, ranker: p.ranker, n: COVER_POOL, past: [], history: [], events: [], shown: [], last_break_minutes: 0, steer: emptySteer() })
        .then((a) => {
          const clip = a.items.find((i) => i.pid === p.cover) ?? a.items[0];
          if (clip) setClips((c) => ({ ...c, [p.name]: clip }));
        })
        .catch(() => setError(true));
    });
  }, []);

  return (
    <main className="mx-auto flex h-dvh min-h-[620px] w-full max-w-6xl flex-col px-3 pb-4 pt-5 lg:px-8 lg:pb-8 lg:pt-10">
      <header className="text-center">
        <div className="flex items-center justify-center gap-2 text-sm font-semibold tracking-tight">
          <span aria-hidden className="size-2.5 rounded-full bg-sun shadow-[0_0_12px] shadow-sun/60" />detoks
        </div>
        <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight lg:text-5xl">Choose your algorithm</h1>
        <p className="mt-1 text-sm text-mist lg:text-base">Tap one and start scrolling. Change it whenever you like.</p>
      </header>
      {error && <p role="alert" className="mt-3 rounded-xl bg-ember/15 p-3 text-sm text-ember">Can&rsquo;t reach the feed at {rankerUrl()}.</p>}
      <div className="mt-4 grid min-h-0 flex-1 grid-cols-2 grid-rows-[0.8fr_1fr_1fr] gap-2 lg:mt-8 lg:grid-cols-5 lg:grid-rows-1 lg:gap-4">
        {PERSONALITIES.map((p, i) => <Tile key={p.name} p={p} clip={clips[p.name]} wide={i === 0} />)}
      </div>
      <Link href="/compare?user=bob" className="mt-4 hidden text-center text-sm font-medium text-mist hover:text-paper lg:block">
        Or watch a typical feed and Detoks side by side ›
      </Link>
    </main>
  );
}

function Tile({ p, clip, wide }: { p: Personality; clip?: FeedItem; wide: boolean }) {
  return (
    <Link href={feedHref(p)} aria-label={`${p.name}. ${p.line}`}
      className={`group relative overflow-hidden rounded-2xl bg-night outline-none ring-inset transition-transform active:scale-[.98] focus-visible:ring-2 focus-visible:ring-paper ${wide ? "col-span-2 lg:col-span-1" : ""}`}>
      {clip && (
        <video src={clip.clip_url} autoPlay muted loop playsInline preload="auto" aria-hidden
          className={`absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105 ${p.ranker === "baseline" ? "grayscale" : ""}`} />
      )}
      <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink via-ink/35 to-ink/10" />
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-3 lg:p-4">
        <span className={`size-12 overflow-hidden rounded-full border-2 lg:size-16 ${wide ? "border-sun" : "border-paper"}`}><Face face={p.face} className="size-full" /></span>
        <span className="text-lg font-bold leading-none [text-shadow:0_1px_3px_rgba(0,0,0,.6)] lg:text-xl">{p.name}</span>
        <span className="text-xs leading-snug text-paper/85 [text-shadow:0_1px_2px_rgba(0,0,0,.6)] lg:text-sm">{p.line}</span>
      </span>
    </Link>
  );
}
