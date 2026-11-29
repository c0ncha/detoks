import { BUILT, PLAN_URL, STILL_TO_BUILD } from "@/lib/roadmap";

const label = "font-mono text-[10px] uppercase tracking-[0.12em] text-mist";

/** Home-page checklist of what's left. The list itself lives in lib/roadmap.ts. */
export default function Roadmap() {
  return (
    <section aria-label="Still to build" className="mt-14">
      <h2 className={label}>Still to build</h2>
      <p className="mt-2 text-sm text-stone">Built so far: {BUILT}.</p>
      <ul className="mt-3 divide-y divide-paper/10 border-y border-paper/10">
        {STILL_TO_BUILD.map((item) => (
          <li key={item.name} className="flex items-baseline gap-3 py-2.5">
            <span aria-hidden className="relative top-0.5 size-3 shrink-0 rounded-[3px] border border-paper/30" />
            <span>
              <span className="text-sm text-paper">{item.name}</span>
              <span className="block text-xs text-mist">{item.note}</span>
            </span>
          </li>
        ))}
      </ul>
      <a href={PLAN_URL} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-sage hover:underline">
        Full list and open decisions in PLAN.md ↗
      </a>
    </section>
  );
}
