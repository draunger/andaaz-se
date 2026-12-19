import { useEffect, useState } from "react";
import { possessive } from "../certainty";

// The backend's status machine, in the order it happens.
const stages = (name) => [
  { status: "UPLOADING", title: "Receiving the recording", sub: "Safely stored in a private Amazon S3 bucket." },
  { status: "TRANSCRIBING", title: `Listening to ${name}`, sub: "Amazon Transcribe writes down every Hindi word, with timings." },
  { status: "THINKING", title: `Writing ${possessive(name)} recipe`,
    sub: "An AI agent on Amazon Bedrock converts “ek katori”, spots where she shows instead of says, and marks what's a guess." },
];

export default function Processing({ data, name, error, onHome }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  if (error || data?.status === "FAILED") {
    return (
      <main className="panel narrow center">
        <span className="eyebrow">Something went wrong</span>
        <h2 className="serif">We couldn't write this one down.</h2>
        <p className="lede">{error || data.error}</p>
        <button className="primary" onClick={onHome}>Try another recording</button>
      </main>
    );
  }

  const list = stages(name);
  const current = Math.max(0, list.findIndex((s) => s.status === (data?.status ?? "UPLOADING")));

  return (
    <main className="panel narrow">
      <span className="eyebrow dot">Processing</span>
      <h2 className="serif">{possessive(name)} recipe is being written down…</h2>
      <p className="lede">Usually one to three minutes. You can keep this page open, or come back to this link later.</p>
      <ol className="stages">
        {list.map((s, i) => (
          <li key={s.status} className={i < current ? "done" : i === current ? "active" : ""}>
            <span className="stage-dot">{i < current ? "✓" : i === current ? <span className="spinner" /> : i + 1}</span>
            <span>
              <b>{s.title}</b>
              <small>{s.sub}</small>
            </span>
          </li>
        ))}
      </ol>
      <p className="muted small">{seconds}s elapsed</p>
    </main>
  );
}
