import { useEffect, useState } from "react";
import { getRecipe } from "../api";
import RecipeView from "./RecipeView";

const POLL_MS = 3000;

// The backend's status machine, in the order it happens.
const STAGES = [
  { status: "UPLOADING", label: "Receiving the recording" },
  { status: "TRANSCRIBING", label: "Listening to Nani (Amazon Transcribe)" },
  { status: "THINKING", label: "Writing the recipe (AI agent on Amazon Bedrock)" },
];

export default function ProgressScreen({ recipeId, onStartOver }) {
  const [data, setData] = useState(null);
  const [fatal, setFatal] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const finished = data && (data.status === "DONE" || data.status === "FAILED");

  // Poll until DONE or FAILED. A network blip just waits for the next tick.
  useEffect(() => {
    if (finished) return;
    let cancelled = false;
    async function poll() {
      try {
        const d = await getRecipe(recipeId);
        if (!cancelled) setData(d);
      } catch (e) {
        if (!cancelled && /not found|Invalid/i.test(e.message)) setFatal("We couldn't find that recipe.");
      }
    }
    poll();
    const timer = setInterval(poll, POLL_MS);
    const clock = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => { cancelled = true; clearInterval(timer); clearInterval(clock); };
  }, [recipeId, finished]);

  if (fatal || data?.status === "FAILED") {
    return (
      <main className="card center">
        <h2>😔 Something went wrong</h2>
        <p>{fatal || data.error}</p>
        <button onClick={onStartOver}>Try another recording</button>
      </main>
    );
  }

  if (data?.status === "DONE") return <RecipeView data={data} onStartOver={onStartOver} />;

  const current = STAGES.findIndex((s) => s.status === (data?.status ?? "UPLOADING"));
  return (
    <main className="card progress">
      <h2>🍳 Nani's recipe is being written…</h2>
      <p className="muted">Usually 1-3 minutes. You can keep this page open or come back to this link later.</p>
      <ul className="stages">
        {STAGES.map((s, i) => (
          <li key={s.status} className={i < current ? "done" : i === current ? "active" : ""}>
            <span className="dot">{i < current ? "✓" : i === current ? <span className="spinner" /> : ""}</span>
            {s.label}
          </li>
        ))}
      </ul>
      <p className="muted small">{seconds}s elapsed</p>
    </main>
  );
}
