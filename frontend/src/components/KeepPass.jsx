import { useState } from "react";
import { possessive } from "../certainty";

// "Keep & pass it on": the reason this app exists. Share it with family, print it.
export default function KeepPass({ data, name }) {
  const { recipe } = data;
  const [copied, setCopied] = useState(false);
  const link = window.location.href;
  const message = `${possessive(name)} ${recipe.title}, written down at last 🍲\n${link}`;

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="panel narrow">
      <span className="eyebrow dot">Keep &amp; pass it on</span>
      <h2 className="serif">{possessive(name)} {recipe.title}, for the next generation.</h2>
      <p className="lede">
        A recipe that lived only in her hands is now something the whole family can cook. Send it to
        the cousins' group, or print it for the fridge door.
      </p>

      <div className="keep-grid">
        <button className="action-card" onClick={copy}>
          <span className="icon-circle">🔗</span>
          <span className="grow"><b>{copied ? "Copied!" : "Copy the link"}</b><small>Anyone with it can open the recipe</small></span>
        </button>
        <a className="action-card" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          <span className="icon-circle">💬</span>
          <span className="grow"><b>Send on WhatsApp</b><small>To the family group</small></span>
        </a>
        <button className="action-card" onClick={() => window.print()}>
          <span className="icon-circle">🖨</span>
          <span className="grow"><b>Print or save as PDF</b><small>A clean card for the kitchen</small></span>
        </button>
      </div>

      <p className="muted small">
        Privacy: the recording is private and deleted automatically after 7 days. The written recipe stays.
      </p>
      <PrintCard recipe={recipe} name={name} />
    </main>
  );
}

const MARK = { clear: "✓", estimated: "≈", watch: "👁" };

// Invisible on screen; it is the only thing that appears when you print.
function PrintCard({ recipe, name }) {
  return (
    <article className="print-only">
      <h1>{possessive(name)} {recipe.title}</h1>
      {recipe.title_local && <p>{recipe.title_local}</p>}
      <h3>Ingredients</h3>
      <ul>{recipe.ingredients.map((i, k) => <li key={k}>{MARK[i.certainty]} <b>{i.name}</b>: {i.amount}</li>)}</ul>
      <h3>Steps</h3>
      <ol>{recipe.steps.map((s) => <li key={s.number}>{s.instruction}{s.done_when ? ` (done when ${s.done_when})` : ""}</li>)}</ol>
      <p className="small">✓ she said it · ≈ estimated from a desi measure · 👁 watch her in the recording. Written down with Andaaz Se.</p>
    </article>
  );
}
