import { useRef, useState } from "react";

// Our three honesty levels (same values as the backend's Certainty enum).
const CERTAINTY = {
  clear: { icon: "✅", label: "Clear", hint: "Nani said it plainly" },
  estimated: { icon: "🟡", label: "Estimated", hint: "Converted from a desi measure" },
  watch: { icon: "🔴", label: "Watch Nani", hint: "She showed it: tap the time to watch" },
};

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function RecipeView({ data, onStartOver }) {
  const { recipe, videoUrl, contentType, transcript } = data;
  const player = useRef(null);
  const [doneSteps, setDoneSteps] = useState(new Set());
  const isAudio = contentType?.startsWith("audio/");

  // The key feature: jump the video to the moment Nani says or shows something.
  function seek(seconds) {
    const p = player.current;
    if (!p) return;
    p.currentTime = Math.max(0, seconds - 0.5); // half a second of lead-in
    p.play();
    p.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  const TimeChip = ({ t }) =>
    t == null ? null : (
      <button className="chip" onClick={() => seek(t)} title="Play this moment">▶ {fmt(t)}</button>
    );

  const toggleStep = (n) =>
    setDoneSteps((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });

  return (
    <main className="recipe">
      <section className="card media">
        {isAudio ? (
          <audio ref={player} src={videoUrl} controls />
        ) : (
          <video ref={player} src={videoUrl} controls playsInline />
        )}
        <div className="legend">
          {Object.values(CERTAINTY).map((c) => (
            <span key={c.label} title={c.hint}>{c.icon} {c.label}</span>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="title">
          {recipe.title}
          {recipe.title_local && <span className="local"> · {recipe.title_local}</span>}
        </h2>
        <p className="lead">{recipe.summary}</p>
        {recipe.servings && <p className="muted">🍽 {recipe.servings}</p>}

        <h3>Ingredients</h3>
        <ul className="ingredients">
          {recipe.ingredients.map((ing, i) => (
            <li key={i} className={ing.certainty}>
              <span className="badge" title={CERTAINTY[ing.certainty]?.hint}>{CERTAINTY[ing.certainty]?.icon}</span>
              <div className="grow">
                <div><b>{ing.name}</b>: {ing.amount}</div>
                <div className="nani">Nani: “{ing.nani_said}”</div>
                {ing.note && <div className="muted small">{ing.note}</div>}
              </div>
              <TimeChip t={ing.timestamp_sec} />
            </li>
          ))}
        </ul>

        <h3>Steps</h3>
        <ol className="steps">
          {recipe.steps.map((s) => (
            <li key={s.number} className={`${s.certainty} ${doneSteps.has(s.number) ? "ticked" : ""}`}>
              <input type="checkbox" checked={doneSteps.has(s.number)} onChange={() => toggleStep(s.number)}
                     aria-label={`Mark step ${s.number} done`} />
              <div className="grow">
                <div>
                  <span className="badge">{CERTAINTY[s.certainty]?.icon}</span> <b>{s.number}.</b> {s.instruction}
                </div>
                {s.done_when && <div className="cue">👃 Done when: {s.done_when}</div>}
                {s.watch_hint && <div className="watch-hint">👀 {s.watch_hint}</div>}
                <div className="nani">Nani: “{s.nani_said}”</div>
              </div>
              <TimeChip t={s.timestamp_sec} />
            </li>
          ))}
        </ol>

        {recipe.nani_tips?.length > 0 && (
          <>
            <h3>Nani's tips</h3>
            <ul className="tips">{recipe.nani_tips.map((t, i) => <li key={i}>💡 {t}</li>)}</ul>
          </>
        )}

        {recipe.questions_for_nani?.length > 0 && (
          <div className="questions">
            <h3>Ask Nani next time</h3>
            <p className="muted small">Things the recording couldn't tell us, so we didn't guess.</p>
            <ul>{recipe.questions_for_nani.map((q, i) => <li key={i}>❓ {q}</li>)}</ul>
          </div>
        )}

        {transcript && (
          <details className="transcript">
            <summary>What Nani said (transcript)</summary>
            <pre>{transcript}</pre>
            <p className="muted small">(?) = Amazon Transcribe wasn't sure of this word.</p>
          </details>
        )}

        <div className="actions">
          <button onClick={() => navigator.clipboard.writeText(window.location.href)}>🔗 Copy link</button>
          <button className="secondary" onClick={() => window.print()}>🖨 Print</button>
          <button className="secondary" onClick={onStartOver}>➕ New recipe</button>
        </div>
      </section>
    </main>
  );
}
