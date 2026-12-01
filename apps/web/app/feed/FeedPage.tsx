"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import Feed from "@/components/Feed";
import { Layers, Refresh } from "@/components/icons";
import { parseNumber, parseRanker } from "@/lib/params";

export default function FeedPage() {
  const sp = useSearchParams();
  const ranker = parseRanker(sp.get("ranker"));
  const detoks = ranker === "detoks";
  const [behind, setBehind] = useState(false);
  const [round, setRound] = useState(0); // Refresh bumps this to start a new session (new clips: the server skips seen ones)
  return (
    <main className="h-dvh w-full">
      <Feed
        key={`${sp}#${round}`}
        userId={sp.get("user") ?? "bob"}
        ranker={ranker}
        dailyCapMinutes={detoks ? parseNumber(sp.get("cap")) : undefined}
        feedSize={detoks ? parseNumber(sp.get("size")) : undefined}
        behindScenes={behind}
        onCloseBehindScenes={() => setBehind(false)}
        header={<>
          <Link href="/" aria-label="Back" className="flex items-center gap-1.5 text-sm font-medium text-paper [text-shadow:0_1px_2px_rgba(0,0,0,.5)]">
            <span aria-hidden className="text-lg leading-none">‹</span>
            <span className={detoks ? "text-sage" : "text-mist"}>{detoks ? "Detoks" : "Typical"}</span>
          </Link>
          <button onClick={() => setRound((r) => r + 1)} aria-label="Refresh"
            className="flex items-center rounded-full p-1 text-paper/85 hover:text-paper [filter:drop-shadow(0_1px_2px_rgba(0,0,0,.5))]">
            <Refresh />
          </button>
          <button onClick={() => setBehind((b) => !b)} aria-pressed={behind} aria-label="Behind the scenes"
            className={`hidden items-center gap-1.5 rounded-full px-2 py-1 text-xs lg:flex font-medium [text-shadow:0_1px_2px_rgba(0,0,0,.5)] ${behind ? "bg-paper/15 text-paper" : "text-paper/85"}`}>
            <Layers className="[filter:drop-shadow(0_1px_2px_rgba(0,0,0,.5))]" />
            <span className="hidden lg:inline">Behind the scenes</span>
          </button>
        </>}
      />
    </main>
  );
}
