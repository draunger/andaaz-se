import { useRef, useState } from "react";
import { Badge, CERTAINTY, fmt, possessive } from "../certainty";
import { Eye, Play, Quote } from "./Icons";
import Media, { seekTo } from "./Media";

export default function RecipeView({ data, name, onCook }) {
  const { recipe, transcript, durationSec } = data;
  const player = useRef(null);
  const [ticked, setTicked] = useState(new Set());

  // The key feature: jump the recording to the moment she says or shows something.
  const play = (t) => {
    seekTo(player.current, t);
    player.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const toggle = (n) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });

  return (
    <main className="recipe">
      <header className="recipe-head">
        <span className="eyebrow dot">{possessive(name)} recipe</span>
        <h1 className="serif">{recipe.title}</h1>
        {recipe.title_local && <p className="local">{recipe.title_local}</p>}
        <p className="lede">{recipe.summary}</p>
        <div className="meta">
          {recipe.servings && <span>🍽 {recipe.servings}</span>}
          <span>{recipe.ingredients.length} ingredients</span>
          <span>{recipe.steps.length} steps</span>
          {durationSec && <span>from a {fmt(durationSec)} recording</span>}
          <button className="primary" onClick={onCook}>Start cook mode →</button>
        </div>
      </header>

      <div className="recipe-grid">
        <aside className="side">
          <div className="thread-card">
            <div className="thread-head"><span className="eyebrow">Her recording</span></div>
            <div className="player"><Media data={data} ref={player} /></div>
            <div className="legend">
              {Object.keys(CERTAINTY).map((k) => <Badge key={k} certainty={k} />)}
            </div>
          </div>

          <div className="thread-card">
            <div className="thread-head"><span className="eyebrow">Ingredients</span></div>
            <ul className="ingredients">
              {recipe.ingredients.map((ing, i) => (
                <li key={i}>
                  <div className="ing-top">
                    <b>{ing.name}</b>
                    {ing.timestamp_sec != null && (
                      <button className="chip" onClick={() => play(ing.timestamp_sec)} title="Play this moment">
                        <Play width={10} height={10} /> {fmt(ing.timestamp_sec)}
                      </button>
                    )}
                  </div>
                  <div className="ing-amount"><span>{ing.amount}</span><Badge certainty={ing.certainty} /></div>
                  <div className="she-said">“{ing.nani_said}”</div>
                  {ing.note && <div className="muted small">{ing.note}</div>}
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <section className="steps">
          {recipe.steps.map((s) => (
            <article key={s.number} className={`thread-card step ${s.certainty} ${ticked.has(s.number) ? "ticked" : ""}`}>
              <div className="thread-head">
                <span className="eyebrow">Step {s.number}</span>
                <label className="tick">
                  <input type="checkbox" checked={ticked.has(s.number)} onChange={() => toggle(s.number)} /> Done
                </label>
              </div>
              <div className="thread-lines">
                <div className="said"><Quote width={15} height={15} /><b>What she said</b><em>{s.nani_said}</em></div>
                {s.timestamp_sec != null && (
                  <button className="timeline" onClick={() => play(s.timestamp_sec)} title="Play this moment">
                    <span><Play width={9} height={9} /> {fmt(s.timestamp_sec)}</span>
                  </button>
                )}
                {(s.done_when || s.watch_hint) && (
                  <div className="did">
                    <Eye width={15} height={15} />
                    <b>{s.watch_hint ? "What to watch" : "What to look for"}</b>
                    <span>{s.watch_hint || s.done_when}{s.watch_hint && s.done_when ? ` · Done when ${s.done_when}` : ""}</span>
                  </div>
                )}
              </div>
              <div className="thread-foot">
                <div>
                  <span className="eyebrow">The written step</span>
                  <strong>{s.instruction}</strong>
                </div>
                <span className="foot-right"><Badge certainty={s.certainty} /></span>
              </div>
            </article>
          ))}

          {recipe.nani_tips?.length > 0 && (
            <div className="thread-card pad">
              <span className="eyebrow">{possessive(name)} tips</span>
              <ul className="plain">{recipe.nani_tips.map((t, i) => <li key={i}>✦ {t}</li>)}</ul>
            </div>
          )}

          {recipe.questions_for_nani?.length > 0 && (
            <div className="thread-card pad ask">
              <span className="eyebrow">Ask {name} next time</span>
              <p className="muted small">The recording couldn't tell us these, so we didn't guess.</p>
              <ul className="plain">{recipe.questions_for_nani.map((q, i) => <li key={i}>? {q}</li>)}</ul>
            </div>
          )}

          {transcript && (
            <details className="thread-card pad transcript">
              <summary>Everything she said (transcript)</summary>
              <pre>{transcript}</pre>
              <p className="muted small">(?) means Amazon Transcribe wasn't sure of that word.</p>
            </details>
          )}
        </section>
      </div>
    </main>
  );
}
