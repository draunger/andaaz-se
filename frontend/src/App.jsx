import { useEffect, useState } from "react";
import { createRecipe, uploadFile } from "./api";
import UploadScreen from "./components/UploadScreen";
import ProgressScreen from "./components/ProgressScreen";

// The recipe ID lives in the URL (?r=r_abc...), so a refresh keeps your place
// and the link can be shared with family.
const idFromUrl = () => new URLSearchParams(window.location.search).get("r");

export default function App() {
  const [recipeId, setRecipeId] = useState(idFromUrl);
  const [uploadPct, setUploadPct] = useState(null); // null = not uploading
  const [error, setError] = useState(null);

  // Browser back/forward buttons move between recipes.
  useEffect(() => {
    const onPop = () => setRecipeId(idFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  async function handleFile(file) {
    setError(null);
    try {
      setUploadPct(0);
      const { recipeId, upload } = await createRecipe(file); // 1. tracking slip + pass
      await uploadFile(upload, file, setUploadPct);          // 2. file -> S3 directly
      window.history.pushState(null, "", `?r=${recipeId}`);  // 3. remember it in the URL
      setRecipeId(recipeId);                                 //    and start watching it
    } catch (e) {
      setError(e.message);
    } finally {
      setUploadPct(null);
    }
  }

  function startOver() {
    window.history.pushState(null, "", window.location.pathname);
    setRecipeId(null);
  }

  return (
    <div className="page">
      <header className="brand" onClick={startOver}>
        <span className="logo">🍲</span>
        <div>
          <h1>Andaaz Se</h1>
          <p>Nani's recipes, written down for the rest of us</p>
        </div>
      </header>

      {recipeId ? (
        <ProgressScreen key={recipeId} recipeId={recipeId} onStartOver={startOver} />
      ) : (
        <UploadScreen onFile={handleFile} uploadPct={uploadPct} error={error} />
      )}

      <footer>
        Built on AWS: S3 · Transcribe · Lambda · EventBridge · Bedrock (Strands Agents) · DynamoDB · Amplify
      </footer>
    </div>
  );
}
