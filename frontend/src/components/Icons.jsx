// Small line icons (inline SVG: no icon library needed, inherits text color).
const base = {
  width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
};

export const Upload = (p) => (
  <svg {...base} {...p}><path d="M12 15V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /></svg>
);
export const Book = (p) => (
  <svg {...base} {...p}><path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5zM12 6v14" /></svg>
);
export const Arrow = (p) => <svg {...base} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
export const Heart = (p) => (
  <svg {...base} {...p}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
);
export const Eye = (p) => (
  <svg {...base} {...p}><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="2.5" /></svg>
);
export const Quote = (p) => (
  <svg {...base} {...p}><path d="M5 18c3 0 4-2 4-5V7H4v6h4M15 18c3 0 4-2 4-5V7h-5v6h4" /></svg>
);
export const Play = (p) => <svg {...base} {...p}><path d="M7 5l12 7-12 7z" fill="currentColor" /></svg>;
export const Video = (p) => (
  <svg {...base} {...p}><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3" /></svg>
);
export const Check = (p) => <svg {...base} {...p}><path d="M5 12l5 5 9-10" /></svg>;
