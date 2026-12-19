import { useRef, useState } from "react";
import { ACCEPTED_TYPES } from "../api";
import { Badge, possessive } from "../certainty";
import { Arrow, Book, Eye, Quote, Upload, Video } from "./Icons";

const MAX_MB = 200; // same limit the backend enforces in the S3 upload pass
const EXAMPLE_ID = import.meta.env.VITE_EXAMPLE_RECIPE_ID;
const NAMES = ["Dadi", "Nani", "Maa", "Amma"];

// Check the file in the browser first: instant, friendly feedback.
// (The backend checks again: never trust the browser alone.)
function problemWith(file) {
  if (!ACCEPTED_TYPES.includes(file.type))
    return "Please choose a video or voice recording (mp4, webm, m4a, mp3, wav, ogg, flac).";
  if (file.size > MAX_MB * 1024 * 1024) return `That file is over ${MAX_MB} MB. Try a shorter clip.`;
  return null;
}

export default function Home({ name, onName, onFile, onSample, uploadPct, error }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [typing, setTyping] = useState(!NAMES.includes(name));
  const busy = uploadPct !== null;

  function pick(file) {
    if (!file || busy) return;
    const problem = problemWith(file);
    setLocalError(problem);
    if (!problem) onFile(file);
  }

  return (
    <main className="home">
      <section className="hero-copy">
        <span className="eyebrow dot">Recipes that were never written down</span>
        <h1>
          Some recipes aren't written. <em>They're remembered.</em>
        </h1>
        <p className="lede">
          We line up what she <b>says</b> with the moment she says it, so "thoda sa" becomes
          something you can cook with confidence.
        </p>

        <span className="eyebrow">Whose recipe is this?</span>
        <div className="names">
          {NAMES.map((n) => (
            <button key={n} className={!typing && name === n ? "on" : ""}
                    onClick={() => { setTyping(false); onName(n); }}>
              {n}
            </button>
          ))}
          {typing ? (
            <input autoFocus className="on" value={NAMES.includes(name) ? "" : name} placeholder="Her name"
                   maxLength={20} onChange={(e) => onName(e.target.value || "Dadi")} />
          ) : (
            <button onClick={() => setTyping(true)}>Type a name</button>
          )}
        </div>

        <div className="actions-row">
          <div
            className={`action-card ${dragging ? "dragging" : ""} ${busy ? "busy" : ""}`}
            role="button" tabIndex={0}
            onClick={() => input.current.click()}
            onKeyDown={(e) => e.key === "Enter" && input.current.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
          >
            <span className="icon-circle"><Upload /></span>
            <span className="grow">
              <b>{busy ? `Uploading… ${Math.round(uploadPct * 100)}%` : "Upload her video or voice note"}</b>
              {busy ? (
                <span className="bar"><span style={{ width: `${uploadPct * 100}%` }} /></span>
              ) : (
                <small>Video works best · up to {MAX_MB} MB</small>
              )}
            </span>
            <Arrow />
            <input ref={input} type="file" accept={ACCEPTED_TYPES.join(",")} hidden
                   onChange={(e) => pick(e.target.files[0])} />
          </div>

          {EXAMPLE_ID && (
            <button className="action-card sample" onClick={() => onSample(EXAMPLE_ID)}>
              <span className="icon-circle"><Book /></span>
              <span className="grow">
                <b>Try {possessive(name)} suji halwa</b>
                <small>Open the complete sample recipe</small>
              </span>
              <Arrow />
            </button>
          )}
        </div>

        {(localError || error) && <p className="error">⚠️ {localError || error}</p>}
        <p className="note">
          <Video width={15} height={15} /> Video lets you replay her hands, bowls and "itna". Audio works too.
        </p>
      </section>

      <HeroThread />
    </main>
  );
}

// "The thread, in one moment": a real moment from our sample recipe,
// showing how her words + a timestamp become a written step.
function HeroThread() {
  const [photo, setPhoto] = useState(true); // use /hero.jpg if present, else the illustration
  return (
    <aside className="thread-card hero-thread">
      <div className="thread-head">
        <span className="eyebrow">The thread, in one moment</span>
        <span className="spark">✦ words meet hands</span>
      </div>
      <div className="hero-media">
        {photo ? (
          <img src="/hero.jpg" alt="Hands pouring into a kadhai" onError={() => setPhoto(false)} />
        ) : (
          <KadhaiArt />
        )}
        <span className="stamp"><b>0:08</b> FROM VIDEO</span>
      </div>
      <div className="thread-lines">
        <div className="said"><Quote width={15} height={15} /><b>What she said</b><em>Ab itni cheeni daalo…</em></div>
        <div className="timeline"><span>0:08</span></div>
        <div className="did"><Eye width={15} height={15} /><b>What to watch</b><span>How much sugar she pours from the katori.</span></div>
      </div>
      <div className="thread-foot">
        <div>
          <span className="eyebrow">The written step</span>
          <strong>Add sugar, as much as she pours</strong>
        </div>
        <span className="foot-right"><Badge certainty="watch" /></span>
      </div>
    </aside>
  );
}

// Drawn kadhai on a stove, used when there is no hero photo.
function KadhaiArt() {
  return (
    <svg viewBox="0 0 600 280" className="kadhai" role="img" aria-label="A kadhai of halwa on a stove">
      <defs>
        <linearGradient id="wall" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#5a4636" /><stop offset="1" stopColor="#2e231b" />
        </linearGradient>
        <radialGradient id="halwa" cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#f2a649" /><stop offset="0.6" stopColor="#d9762b" /><stop offset="1" stopColor="#a6501d" />
        </radialGradient>
        <linearGradient id="steel" x1="0" x2="1">
          <stop offset="0" stopColor="#d9d6cf" /><stop offset="0.5" stopColor="#f7f5f0" /><stop offset="1" stopColor="#a9a59c" />
        </linearGradient>
      </defs>
      <rect width="600" height="280" fill="url(#wall)" />
      <rect y="200" width="600" height="80" fill="#1d1712" />
      <ellipse cx="300" cy="215" rx="230" ry="38" fill="#3b3a38" />
      <ellipse cx="300" cy="212" rx="200" ry="28" fill="#141414" />
      <path d="M95 165 Q300 300 505 165 Z" fill="#1b1b1b" />
      <ellipse cx="300" cy="165" rx="205" ry="42" fill="#262626" />
      <ellipse cx="300" cy="168" rx="180" ry="32" fill="url(#halwa)" />
      {Array.from({ length: 26 }).map((_, i) => (
        <circle key={i} cx={150 + ((i * 53) % 300)} cy={152 + ((i * 17) % 30)} r={2 + (i % 3)}
                fill={i % 4 ? "#f6c36b" : "#8c3d14"} opacity="0.8" />
      ))}
      <path d="M498 160 q40 -4 70 8" stroke="#1b1b1b" strokeWidth="12" strokeLinecap="round" fill="none" />
      <path d="M102 160 q-40 -4 -70 8" stroke="#1b1b1b" strokeWidth="12" strokeLinecap="round" fill="none" />
      <path d="M330 30 q30 -14 60 0 l-6 34 q-24 10 -48 0z" fill="url(#steel)" transform="rotate(28 360 40)" />
      <path d="M345 78 C 340 110, 333 130, 330 158" stroke="#f3c64f" strokeWidth="6" fill="none" strokeLinecap="round" opacity="0.9" />
      {[200, 260, 420].map((x, i) => (
        <path key={x} d={`M${x} 120 q-12 -22 0 -44 q12 -22 0 -44`} stroke="#fff" strokeWidth="3"
              fill="none" opacity="0.18" strokeLinecap="round" className={`steam s${i}`} />
      ))}
    </svg>
  );
}
