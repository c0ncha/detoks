import type { Personality } from "@/lib/personalities";

/** Our own little portraits, one per personality: flat shapes, drawn on a 64px grid. */
export default function Face({ face, className }: { face: Personality["face"]; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      {face === "you" && (
        <><rect width="64" height="64" className="fill-sun" /><circle cx="24" cy="36" r="15" className="fill-ink" /><circle cx="45" cy="24" r="10" className="fill-ember" /><circle cx="46" cy="47" r="7" className="fill-paper" />
          <path d="M24 29v14M17 36h14" className="stroke-sun" strokeWidth="3.5" strokeLinecap="round" /></>
      )}
      {face === "typical" && (
        <><rect width="64" height="64" className="fill-stone" /><rect x="19" y="10" width="26" height="44" rx="5" className="fill-ink" /><rect x="22" y="15" width="20" height="33" rx="2" className="fill-mist" />
          <path d="M32 23v16m0 0-6-6m6 6 6-6" className="stroke-ink" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" /></>
      )}
      {face === "bob" && (
        <><rect width="64" height="64" className="fill-plum" /><path d="M8 64c0-14 10-20 24-20s24 6 24 20z" className="fill-lake" /><circle cx="32" cy="30" r="14" fill="#d9a77f" />
          <path d="M17 29a15 15 0 0 1 30 0c-4-5-9-7-15-7s-11 2-15 7z" className="fill-ink" /><path d="M16 32a16 16 0 0 1 32 0" className="stroke-paper" strokeWidth="3" fill="none" />
          <rect x="12" y="29" width="7" height="11" rx="3" className="fill-ember" /><rect x="45" y="29" width="7" height="11" rx="3" className="fill-ember" />
          <path d="M25 32h4m6 0h4" className="stroke-ink" strokeWidth="2.5" strokeLinecap="round" /><path d="M29 39h6" className="stroke-ink" strokeWidth="2" strokeLinecap="round" /></>
      )}
      {face === "kid" && (
        <><rect width="64" height="64" className="fill-sage" /><path d="M12 64c0-12 9-17 20-17s20 5 20 17z" className="fill-ember" /><circle cx="32" cy="33" r="14" fill="#f0c9a4" />
          <path d="M17 31c0-10 7-16 15-16s15 6 15 16c-8-3-22-3-30 0z" className="fill-sun" /><path d="M42 28c6 0 11 1 13 4-4 1-9 1-13-1z" className="fill-sun" />
          <circle cx="27" cy="35" r="2" className="fill-ink" /><circle cx="37" cy="35" r="2" className="fill-ink" /><path d="M27 40c3 3 7 3 10 0" className="stroke-ink" strokeWidth="2" fill="none" strokeLinecap="round" /></>
      )}
      {face === "george" && (
        <><rect width="64" height="64" className="fill-lake" /><path d="M8 64c0-14 10-19 24-19s24 5 24 19z" className="fill-moss" /><circle cx="32" cy="31" r="14" fill="#8a5a3c" />
          <path d="M18 28c0-9 6-14 14-14s14 5 14 14c-3-4-7-5-14-5s-11 1-14 5z" className="fill-ink" /><path d="M18 25h28" className="stroke-ember" strokeWidth="4" />
          <circle cx="27" cy="32" r="2" className="fill-ink" /><circle cx="37" cy="32" r="2" className="fill-ink" /><path d="M26 37c3 5 9 5 12 0z" className="fill-paper" /></>
      )}
    </svg>
  );
}
