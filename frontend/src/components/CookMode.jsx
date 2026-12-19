import { useEffect, useRef, useState } from "react";
import { Badge, fmt, possessive } from "../certainty";
import { Eye, Play, Quote } from "./Icons";
import Media, { seekTo } from "./Media";

// One step at a time, big text, for a phone propped up in the kitchen.
export default function CookMode({ data, name, onExit }) {
  const { recipe } = data;
  const steps = recipe.steps;
  const [i, setI] = useState(0);
  const [showIngredients, setShowIngredients] = useState(true);
  const player = useRef(null);
  const step = steps[i];
  const go = (d) => setI((x) => Math.min(steps.length - 1, Math.max(0, x + d)));

  // Arrow keys move between steps.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Keep the screen on while cooking (supported in most mobile browsers).
  useEffect(() => {
    let lock;
    navigator.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    return () => lock?.release();
  }, []);

  if (showIngredients) {
    return (
      <main className="panel cook">
        <span className="eyebrow dot">Cook mode · before you start</span>
        <h2 className="serif">Get these ready</h2>
        <ul className="gather">
          {recipe.ingredients.map((ing, k) => (
            <li key={k}>
              <label>
                <input type="checkbox" /> <b>{ing.name}</b> <span>{ing.amount}</span>
              </label>
              <Badge certainty={ing.certainty} />
            </li>
          ))}
        </ul>
        <div className="cook-nav">
          <button className="ghost" onClick={onExit}>Back to recipe</button>
          <button className="primary" onClick={() => setShowIngredients(false)}>Start cooking →</button>
        </div>
      </main>
    );
  }

  return (
    <main className="panel cook">
      <div className="cook-top">
        <span className="eyebrow dot">{possessive(name)} {recipe.title} · step {i + 1} of {steps.length}</span>
        <button className="ghost small" onClick={onExit}>Exit cook mode</button>
      </div>
      <div className="progress-dots">
        {steps.map((s, k) => (
          <button key={s.number} className={k === i ? "on" : k < i ? "past" : ""} onClick={() => setI(k)}
                  aria-label={`Step ${k + 1}`} />
        ))}
      </div>

      <h2 className="cook-step serif">{step.instruction}</h2>
      <div className="cook-badge"><Badge certainty={step.certainty} /></div>

      {step.done_when && <p className="cook-cue"><Eye width={18} height={18} /> Done when {step.done_when}</p>}
      {step.watch_hint && <p className="cook-cue watch"><Eye width={18} height={18} /> {step.watch_hint}</p>}
      <p className="cook-said"><Quote width={16} height={16} /> <em>“{step.nani_said}”</em></p>

      <div className="cook-media">
        <Media data={data} ref={player} />
        {step.timestamp_sec != null && (
          <button className="chip big" onClick={() => seekTo(player.current, step.timestamp_sec)}>
            <Play width={12} height={12} /> Hear her say it · {fmt(step.timestamp_sec)}
          </button>
        )}
      </div>

      <div className="cook-nav">
        <button className="ghost" disabled={i === 0} onClick={() => go(-1)}>← Previous</button>
        {i < steps.length - 1 ? (
          <button className="primary" onClick={() => go(1)}>Next step →</button>
        ) : (
          <button className="primary" onClick={onExit}>Done! 🎉</button>
        )}
      </div>
    </main>
  );
}
