// Detoks's own line icons (24px grid, 1.75 stroke). Not taken from any other app.
type P = { className?: string; filled?: boolean };
const base = { width: 28, height: 28, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75,
  strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export const Heart = ({ className, filled }: P) => (
  <svg {...base} className={className} fill={filled ? "currentColor" : "none"}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </svg>
);
export const Send = ({ className, filled }: P) => (
  <svg {...base} className={className} fill={filled ? "currentColor" : "none"}>
    <path d="M4 12 20 4l-5 16-3.5-6.5z" /><path d="m11.5 13.5 3-3" />
  </svg>
);
export const Comment = ({ className, filled }: P) => (
  <svg {...base} className={className} fill={filled ? "currentColor" : "none"}>
    <path d="M4.500 11.500c0-4 3.400-7 7.500-7s7.500 3 7.500 7-3.400 7-7.500 7c-1 0-2-.2-2.900-.5L5 19.500l1-3.300a6.700 6.700 0 0 1-1.500-4.700z" />
  </svg>
);
export const Info = ({ className }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="8.5" /><path d="M12 11v5" /><circle cx="12" cy="8" r=".6" fill="currentColor" />
  </svg>
);
export const Sound = ({ className, filled: on }: P) => (
  <svg {...base} width={22} height={22} className={className}>
    <path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" />
    {on ? <path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="m15.5 9.5 5 5m0-5-5 5" />}
  </svg>
);
export const NotForMe = ({ className }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="8.5" /><path d="M8 12h8" />
  </svg>
);
/** Behind the scenes: a card with another one peeking out from behind it. */
export const Layers = ({ className }: P) => (
  <svg {...base} width={20} height={20} className={className}>
    <rect x="4" y="8" width="11" height="12" rx="2" /><path d="M9 4.5h9a2 2 0 0 1 2 2V16" />
  </svg>
);
/** Edit your algorithm: a pencil. `locked` adds a padlock, for the feed you can't edit. */
export const Pencil = ({ className, locked }: P & { locked?: boolean }) => (
  <svg {...base} width={22} height={22} className={className}>
    <path d="m4.5 19.5 1-4.2L16 4.8a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.700 18.500z" />
    {locked && <g className="text-mist"><rect x="13" y="15" width="8.500" height="6.500" rx="1.300" fill="#0f1110" /><path d="M15 15v-1.200a2.250 2.250 0 0 1 4.500 0V15" /></g>}
  </svg>
);
/** Refresh: one open circular arrow. */
export const Refresh = ({ className }: P) => (
  <svg {...base} width={20} height={20} className={className}>
    <path d="M19 12a7 7 0 1 1-2.05-4.95" /><path d="M19 4.5V8h-3.5" />
  </svg>
);
