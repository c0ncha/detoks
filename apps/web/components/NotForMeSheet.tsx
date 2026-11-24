"use client";

import { useId, useState } from "react";
import type { FeedbackKind } from "@/lib/api";

const UNDO: Partial<Record<FeedbackKind, FeedbackKind>> = { less: "undo_less", none: "undo_none" };

/**
 * "Not for me": the viewer tells the ranker to show less of a topic or none of it. The result is
 * confirmed in place with an Undo, so the control visibly does something (docs/design.md).
 */
export default function NotForMeSheet({ topic, onChoose, onClose }: {
  topic: string;
  onChoose: (kind: FeedbackKind) => Promise<string>;
  onClose: () => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [last, setLast] = useState<FeedbackKind | null>(null);

  const choose = async (kind: FeedbackKind) => {
    setMessage(await onChoose(kind));
    setLast(kind);
  };
  const undo = last ? UNDO[last] : undefined;

  return (
    <div className="absolute inset-0 z-20 flex items-end bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-label="Not for me" onClick={(e) => e.stopPropagation()}
        className="w-full rounded-t-3xl bg-night px-5 pb-8 pt-3 text-paper">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-mist/40" />
        <h2 className="font-serif text-2xl">Not for me</h2>
        <p className="mt-1 text-sm text-mist">Tell the feed what to change. You can undo it.</p>

        <ul className="mt-5 divide-y divide-paper/10 border-y border-paper/10">
          <Option label="Show less of this" detail={`Fewer ${topic} videos from now on`} onClick={() => choose("less")} />
          <Option label="No videos like this" detail={`No ${topic} at all, until you undo`} onClick={() => choose("none")} />
        </ul>

        {message && (
          <div role="status" className="mt-5 flex items-center justify-between gap-4 text-sm">
            <span>{message}</span>
            {undo && <button onClick={() => choose(undo)} className="font-medium text-sage underline underline-offset-4">Undo</button>}
          </div>
        )}
        <button onClick={onClose} className="mt-6 w-full rounded-full bg-paper/10 py-3 text-sm font-medium">Done</button>
      </div>
    </div>
  );
}

function Option({ label, detail, onClick }: { label: string; detail: string; onClick: () => void }) {
  const detailId = useId();
  return (
    <li>
      <button onClick={onClick} aria-label={label} aria-describedby={detailId}
        className="flex w-full items-baseline justify-between gap-4 py-3.5 text-left">
        <span className="font-medium">{label}</span>
        <span id={detailId} className="text-right text-xs text-mist">{detail}</span>
      </button>
    </li>
  );
}
