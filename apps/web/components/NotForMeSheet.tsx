"use client";

import { useId, useState } from "react";
import type { FeedbackKind, FeedItem } from "@/lib/api";

const UNDO: Partial<Record<FeedbackKind, FeedbackKind>> = { less: "undo_less", none: "undo_none", none_sub: "undo_none_sub" };

/**
 * "Not for me": less of a topic, none of it, or none of one kind of it. The result is confirmed in place with an
 * Undo, so the control visibly does something (docs/design.md).
 */
export default function NotForMeSheet({ item, onChoose, onClose }: {
  item: FeedItem;
  onChoose: (kind: FeedbackKind) => Promise<string>;
  onClose: () => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [last, setLast] = useState<FeedbackKind | null>(null);
  const { category: topic, subtopic } = item;

  const choose = async (kind: FeedbackKind) => {
    setMessage(await onChoose(kind));
    setLast(kind);
  };
  const undo = last ? UNDO[last] : undefined;

  return (
    <div className="absolute inset-0 z-20 flex items-end bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-label="Not for me" onClick={(e) => e.stopPropagation()}
        className="max-h-[85%] w-full overflow-y-auto rounded-t-3xl bg-night px-5 pb-8 pt-3 text-paper">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-mist/40" />
        <h2 className="text-xl font-bold">Not for me</h2>
        <p className="mt-1 text-sm text-mist">Your next clip changes right away. You can undo it.</p>

        <div className="mt-4 grid gap-2">
          <Option label="Show less of this" detail={`Fewer ${topic} videos`} on={last === "less"} onClick={() => choose("less")} />
          {subtopic && <Option label={`Block just ${subtopic}`} detail={`Keep the rest of ${topic}*`} on={last === "none_sub"} onClick={() => choose("none_sub")} />}
          <Option label="No videos like this" detail={`No ${topic} at all`} on={last === "none"} onClick={() => choose("none")} />
        </div>

        {message && (
          <div role="status" className="mt-4 flex items-center justify-between gap-4 rounded-2xl bg-sage/15 px-4 py-2 text-sm">
            <span>{message}</span>
            {undo && <button onClick={() => choose(undo)} className="min-h-11 shrink-0 rounded-full bg-sage px-4 font-semibold text-ink">Undo</button>}
          </div>
        )}
        <button onClick={onClose} className="mt-4 min-h-12 w-full rounded-full bg-paper/10 text-sm font-semibold">Done</button>
        <p className="mt-4 text-xs leading-relaxed text-mist">
          * This dataset labels only broad topics; we added rough subtopics from each clip&rsquo;s text. With richer labels (a vision model
          on every upload), you could block one trend or style, such as Brazilian funk, and keep salsa.
        </p>
      </div>
    </div>
  );
}

function Option({ label, detail, on, onClick }: { label: string; detail: string; on: boolean; onClick: () => void }) {
  const detailId = useId();
  return (
    <button onClick={onClick} aria-label={label} aria-describedby={detailId} aria-pressed={on}
      className={`flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl border px-4 py-2.5 text-left transition-colors active:scale-[.98] ${on ? "border-sage bg-sage/20" : "border-paper/20 bg-paper/10 hover:bg-paper/15"}`}>
      <span>
        <span className="block font-semibold">{label}</span>
        <span id={detailId} className="block text-xs text-mist">{detail}</span>
      </span>
      <span aria-hidden className="text-xl text-mist">{on ? "✓" : "›"}</span>
    </button>
  );
}
