"use client";

import { useState } from "react";

/** Private notes on a clip. The words stay on this device; the feed only learns that you commented. */
export default function CommentSheet({ comments, onPost, onClose }: { comments: string[]; onPost: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const post = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onPost(text.trim());
    setText("");
  };
  return (
    <div className="absolute inset-0 z-20 flex items-end bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-label="Comments" onClick={(e) => e.stopPropagation()} className="max-h-[70%] w-full overflow-y-auto rounded-t-3xl bg-night px-5 pb-8 pt-4 text-paper">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Comments</h2>
          <button onClick={onClose} className="min-h-11 text-sm text-mist">Close</button>
        </div>
        <p className="text-xs text-mist">Only you can see these. The feed learns that you commented, not what you said.</p>
        <ul className="mt-3 space-y-2">
          {comments.map((c, i) => <li key={i} className="rounded-2xl bg-paper/10 px-4 py-2.5 text-sm">{c}</li>)}
        </ul>
        <form onSubmit={post} className="mt-4 flex gap-2">
          <input aria-label="Add a comment" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Say something…"
            className="h-11 min-w-0 flex-1 rounded-full border border-paper/15 bg-transparent px-4 text-base placeholder:text-stone focus:border-sage focus:outline-none" />
          <button disabled={!text.trim()} className="h-11 rounded-full bg-sage px-5 text-sm font-semibold text-ink disabled:opacity-40">Post</button>
        </form>
      </div>
    </div>
  );
}
