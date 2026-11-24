"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, rankerUrl, type Persona } from "@/lib/api";

export default function Picker() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [user, setUser] = useState("bob");
  const [cap, setCap] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.personas().then(setPersonas).catch(() => setError(`Can't reach the ranker at ${rankerUrl()}. Is \`make ranker\` running?`));
  }, []);

  const q = (ranker?: string) => {
    const p = new URLSearchParams({ user });
    if (ranker) p.set("ranker", ranker);
    if (cap) p.set("cap", cap);
    return p.toString();
  };

  return (
    <div className="space-y-6">
      {error && <div className="rounded-xl bg-ember/15 p-3 text-sm text-ember">{error}</div>}
      <section className="space-y-3">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.12em] text-mist">Who is watching</h2>
        <div className="divide-y divide-paper/10 border-y border-paper/10">
          {personas.map((p) => {
            const on = user === p.user_id;
            return (
              <label key={p.user_id} className="group flex cursor-pointer items-baseline gap-4 py-3.5">
                <input type="radio" name="user" className="sr-only" checked={on} onChange={() => setUser(p.user_id)} />
                <span aria-hidden className={`mt-2 size-2.5 shrink-0 self-start rounded-full transition-colors ${on ? "bg-sun shadow-[0_0_10px] shadow-sun/60" : "bg-paper/15 group-hover:bg-paper/30"}`} />
                <span className="flex-1">
                  <span className={`block font-serif text-xl ${on ? "text-paper" : "text-paper/80"}`}>{p.display_name}</span>
                  <span className="mt-0.5 block text-sm text-mist">{p.description}</span>
                </span>
                {p.parent_controls && <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-ochre">Parent controls</span>}
              </label>
            );
          })}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.12em] text-mist">Daily limit (Detoks only)</h2>
        <input type="number" min={1} placeholder="minutes, optional" value={cap} onChange={(e) => setCap(e.target.value)}
          className="w-full rounded-2xl border border-paper/10 bg-transparent p-3 tabular-nums placeholder:text-stone focus:border-sage focus:outline-none" />
      </section>
      <section className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Link href={`/feed?${q("baseline")}`} className="rounded-full border border-paper/20 p-3 text-center font-medium">Baseline feed</Link>
        <Link href={`/feed?${q("detoks")}`} className="rounded-full bg-sage p-3 text-center font-medium text-ink">Detoks feed</Link>
        <Link href={`/compare?${q()}`} className="rounded-full border border-sage/50 p-3 text-center font-medium text-sage">Compare side by side</Link>
      </section>
    </div>
  );
}
