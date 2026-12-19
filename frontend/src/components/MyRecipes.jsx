import { possessive } from "../certainty";
import { Arrow, Book } from "./Icons";

const STATUS = {
  DONE: "Ready",
  FAILED: "Couldn't be written",
};

const when = (ms) =>
  new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function MyRecipes({ recipes, onOpen, onForget, onHome }) {
  return (
    <main className="panel narrow">
      <span className="eyebrow dot">My recipes</span>
      <h2 className="serif">Your family's recipe box</h2>
      <p className="lede">
        Every recipe you write down or open here is remembered on this device. No account needed.
        To keep one forever, or to open it on another phone, use <b>Keep &amp; pass it on</b> to save its link.
      </p>

      {recipes.length === 0 ? (
        <div className="thread-card pad empty">
          <p>No recipes yet.</p>
          <button className="primary" onClick={onHome}>Write down the first one →</button>
        </div>
      ) : (
        <ul className="my-list">
          {recipes.map((r) => (
            <li key={r.id}>
              <button className="action-card" onClick={() => onOpen(r.id, r.name)}>
                <span className="icon-circle"><Book /></span>
                <span className="grow">
                  <b>{r.title ? `${possessive(r.name || "Dadi")} ${r.title}` : `${possessive(r.name || "Dadi")} recipe`}</b>
                  <small>
                    {STATUS[r.status] || "Being written…"} · added {when(r.addedAt)}
                  </small>
                </span>
                <Arrow />
              </button>
              <button className="forget" title="Remove from this list (the recipe itself is not deleted)"
                      onClick={() => onForget(r.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="muted small">
        This list lives only in this browser. Clearing your browser data empties it, but the recipes
        still exist and their links still work.
      </p>
    </main>
  );
}
