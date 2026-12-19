import { Check, Eye } from "./components/Icons";

// Our three honesty levels (same values as the backend's Certainty enum).
export const CERTAINTY = {
  clear: { label: "She said it", hint: "She said this plainly", icon: Check },
  estimated: { label: "We estimated", hint: "Converted from a desi measure like 'ek katori'", icon: null },
  watch: { label: "Watch her", hint: "She showed it instead of saying it: play this moment", icon: Eye },
};

export function Badge({ certainty }) {
  const c = CERTAINTY[certainty] ?? CERTAINTY.estimated;
  const Icon = c.icon;
  return (
    <span className={`badge badge-${certainty}`} title={c.hint}>
      {Icon ? <Icon width={13} height={13} /> : <span className="approx">≈</span>}
      {c.label}
    </span>
  );
}

// 75.3 -> "1:15"
export const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// "Dadi" -> "Dadi's"
export const possessive = (name) => (name.endsWith("s") ? `${name}'` : `${name}'s`);
