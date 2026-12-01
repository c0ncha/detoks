"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, rankerUrl, type FeedItem, type Signals } from "@/lib/api";
import { feedHref, PERSONALITIES, type Personality } from "@/lib/personalities";
import { emptySteer } from "@/lib/viewer";
import Face from "./Face";
import { InstagramMark, TikTokMark } from "./icons/brands";
import SignalsCard from "./SignalsCard";

const COVER_POOL = 10; // how many of a feed's first clips its cover may come from

const HOW = [
  ["You see what it thinks", "The strip at the top shows your topics and time watched, live. Tap the i on any clip to see why it was picked."],
  ["You can change it", "Tap Edit to resize topics like bubbles, ban them, or keep out words. The very next clip changes."],
  ["It has a place to stop", "Clips come in sets of 20, best match first. After each set, you decide whether to go on."],
  ["It stays yours", "Your algorithm is stored on this device, not on our server. Reset erases it."],
];

/** The first screen: pick an algorithm and you're scrolling. Below it, what's different about this feed. */
export default function Landing() {
  const [clips, setClips] = useState<Record<string, FeedItem>>({});
  const [signals, setSignals] = useState<Signals | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    PERSONALITIES.forEach((p) => {
      api.feed({ user_id: p.userId, ranker: p.ranker, n: COVER_POOL, past: [], history: [], events: [], shown: [], last_break_minutes: 0, sets_done: 0, steer: emptySteer() })
        .then((a) => {
          const clip = a.items.find((i) => i.pid === p.cover) ?? a.items[0];
          if (clip) setClips((c) => ({ ...c, [p.name]: clip }));
        })
        .catch(() => setError(true));
    });
    api.signals().then(setSignals).catch(() => {});
  }, []);

  const [own, ...rest] = PERSONALITIES;
  const people = rest.filter((p) => p.ranker === "detoks");
  const typical = rest.find((p) => p.ranker === "baseline")!;

  return (
    <main className="mx-auto w-full max-w-6xl px-3 pb-10 lg:px-8">
      <div className="flex min-h-[640px] flex-col pb-4 pt-5 lg:h-dvh lg:pt-9">
        <header className="text-center">
          <div className="flex items-center justify-center gap-2 text-sm font-semibold tracking-tight">
            <span aria-hidden className="size-2.5 rounded-full bg-sun shadow-[0_0_12px] shadow-sun/60" />detoks
          </div>
          <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight lg:text-5xl">Choose your algorithm</h1>
          <p className="mx-auto mt-1 max-w-md text-sm text-mist lg:max-w-none lg:text-base">A short-video feed you can see inside and change. Tap one and start scrolling.</p>
        </header>
        {error && <p role="alert" className="mt-3 rounded-xl bg-ember/15 p-3 text-sm text-ember">Can&rsquo;t reach the feed at {rankerUrl()}.</p>}

        <div className="mt-4 flex flex-1 flex-col gap-4 lg:mt-7 lg:min-h-0 lg:flex-row lg:gap-5">
          <Group name="Make it yours" className="lg:w-[26%]">
            <Tile p={own} clip={clips[own.name]} big className="h-44 lg:h-full" />
          </Group>
          <Group name="Or start from someone" className="lg:flex-1">
            <div className="grid h-56 grid-cols-3 gap-2 lg:h-full lg:gap-3">
              {people.map((p) => <Tile key={p.name} p={p} clip={clips[p.name]} className="h-full" />)}
            </div>
          </Group>
          <div aria-hidden className="h-px bg-paper/20 lg:mt-7 lg:h-auto lg:w-px" />
          <Group name="What you're used to" className="lg:w-[21%]">
            <Tile p={typical} clip={clips[typical.name]} big className="h-36 lg:h-full">
              <span className="flex items-center gap-2.5"><TikTokMark className="size-7 lg:size-9" /><InstagramMark className="size-7 lg:size-9" /></span>
            </Tile>
          </Group>
        </div>
        <Link href="/compare?user=bob" className="mt-4 hidden text-center text-sm font-medium text-mist hover:text-paper lg:block">
          Or watch a typical feed and Detoks side by side ›
        </Link>
      </div>

      <div className="mt-6 grid gap-8 lg:mt-12 lg:grid-cols-2 lg:gap-12">
        <section aria-label="How it works">
          <h2 className="text-xl font-bold tracking-tight lg:text-2xl">Same clips. A different deal.</h2>
          <dl className="mt-3 divide-y divide-paper/10 border-y border-paper/10">
            {HOW.map(([t, d]) => (
              <div key={t} className="py-3.5"><dt className="font-semibold">{t}</dt><dd className="mt-0.5 text-sm leading-relaxed text-mist">{d}</dd></div>
            ))}
          </dl>
        </section>
        {signals && <SignalsCard signals={signals} />}
      </div>
      <p className="mt-10 text-xs leading-relaxed text-mist">
        A CMU 17-200 class project, not affiliated with TikTok or Instagram. &ldquo;Typical feed&rdquo; is our simplified stand-in for feeds that rank by watch time; it is not their code or data.
      </p>
    </main>
  );
}

function Group({ name, className, children }: { name: string; className: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={name} className={`flex flex-col gap-2 ${className}`}>
      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-mist">{name}</div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

function Tile({ p, clip, big, className, children }: { p: Personality; clip?: FeedItem; big?: boolean; className: string; children?: React.ReactNode }) {
  return (
    <Link href={feedHref(p)} aria-label={`${p.name}. ${p.line}`}
      className={`group relative block overflow-hidden rounded-2xl bg-night outline-none transition-transform active:scale-[.98] focus-visible:ring-2 focus-visible:ring-paper ${className}`}>
      {clip && (
        <video src={clip.clip_url} autoPlay muted loop playsInline preload="auto" aria-hidden
          className={`absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105 ${p.ranker === "baseline" ? "grayscale" : ""}`} />
      )}
      <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-ink/10" />
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-3 lg:p-4">
        {children ?? <span className={`size-12 overflow-hidden rounded-full border-2 lg:size-16 ${p.face === "you" ? "border-sun" : "border-paper"}`}><Face face={p.face} className="size-full" /></span>}
        <span className={`font-bold leading-none [text-shadow:0_1px_3px_rgba(0,0,0,.6)] lg:text-xl ${big ? "text-lg" : "text-[15px]"}`}>{p.name}</span>
        <span className={`leading-snug text-paper/85 [text-shadow:0_1px_2px_rgba(0,0,0,.6)] lg:text-sm ${big ? "text-xs" : "text-[11px]"}`}>{p.line}</span>
      </span>
    </Link>
  );
}
