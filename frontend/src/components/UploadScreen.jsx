import { useRef, useState } from "react";
import { ACCEPTED_TYPES } from "../api";

const MAX_MB = 200; // same limit the backend enforces in the S3 upload pass
const EXAMPLE_ID = import.meta.env.VITE_EXAMPLE_RECIPE_ID;

// Check the file in the browser first: instant, friendly feedback.
// (The backend checks again: never trust the browser alone.)
function problemWith(file) {
  if (!ACCEPTED_TYPES.includes(file.type))
    return "Please choose a video or voice recording (mp4, webm, m4a, mp3, wav, ogg, flac).";
  if (file.size > MAX_MB * 1024 * 1024) return `That file is over ${MAX_MB} MB. Try a shorter clip.`;
  return null;
}

export default function UploadScreen({ onFile, uploadPct, error }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState(null);
  const busy = uploadPct !== null;

  function pick(file) {
    if (!file || busy) return;
    const problem = problemWith(file);
    setLocalError(problem);
    if (!problem) onFile(file);
  }

  return (
    <main className="card upload">
      <h2>Nani doesn't measure. She just knows.</h2>
      <p className="lead">
        Upload a video or voice note of her cooking, in Hindi or Hinglish. We'll turn
        "thoda sa ghee" and "itni cheeni" into a recipe you can actually follow, and we'll be honest
        about which parts are guesses.
      </p>

      <div
        className={`dropzone ${dragging ? "dragging" : ""} ${busy ? "busy" : ""}`}
        onClick={() => input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
      >
        {busy ? (
          <>
            <div className="big">Uploading… {Math.round(uploadPct * 100)}%</div>
            <div className="bar"><div style={{ width: `${uploadPct * 100}%` }} /></div>
          </>
        ) : (
          <>
            <div className="big">🎥 Drop Nani's video here</div>
            <div className="muted">or tap to choose · video or audio · up to {MAX_MB} MB</div>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          hidden
          onChange={(e) => pick(e.target.files[0])}
        />
      </div>

      {(localError || error) && <p className="error">⚠️ {localError || error}</p>}

      <ol className="how">
        <li><b>👂 Listen</b>Amazon Transcribe writes down every Hindi word, with timings.</li>
        <li><b>🧠 Understand</b>An AI agent converts "ek katori" and spots where Nani <i>shows</i> instead of says.</li>
        <li><b>📝 Write</b>You get clear steps, each marked ✅ clear, 🟡 estimated or 🔴 watch Nani.</li>
      </ol>

      {EXAMPLE_ID && (
        <p className="muted center">
          No video handy? <a href={`?r=${EXAMPLE_ID}`}>See an example recipe →</a>
        </p>
      )}
      <p className="muted center small">Videos are private and deleted automatically after 7 days.</p>
    </main>
  );
}
