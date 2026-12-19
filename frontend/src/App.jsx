import { useEffect, useRef, useState } from "react";
import { createRecipe, uploadFile } from "./api";
import { useRecipe } from "./useRecipe";
import { Heart } from "./components/Icons";
import Home from "./components/Home";
import Processing from "./components/Processing";
import RecipeView from "./components/RecipeView";
import CookMode from "./components/CookMode";
import KeepPass from "./components/KeepPass";
import MyRecipes from "./components/MyRecipes";
import { forgetRecipe, loadRecipes, rememberRecipe } from "./myRecipes";

// The recipe ID and the cook's name live in the URL (?r=r_abc&by=Dadi):
// a refresh keeps your place, and a shared link opens as "Dadi's recipe".
const readUrl = () => {
  const q = new URLSearchParams(window.location.search);
  return { id: q.get("r"), name: q.get("by") || "Dadi", tab: q.get("v") };
};
const writeUrl = (id, name) =>
  window.history.pushState(null, "", id ? `?r=${id}&by=${encodeURIComponent(name)}` : window.location.pathname);

const TABS = [
  { key: "home", label: "Home" },
  { key: "processing", label: "Processing", needs: "recipe" },
  { key: "recipe", label: "Recipe", needs: "done" },
  { key: "cook", label: "Cook mode", needs: "done" },
  { key: "keep", label: "Keep & pass it on", needs: "done" },
  { key: "mine", label: "My recipes" },
];

export default function App() {
  const [{ id: initialId, name: initialName, tab }] = useState(readUrl);
  const wantedTab = useRef(["recipe", "cook", "keep"].includes(tab) ? tab : "recipe"); // ?v=cook deep link
  const [recipeId, setRecipeId] = useState(initialId);
  const [name, setName] = useState(initialName);
  const [view, setView] = useState(initialId ? "processing" : tab === "mine" ? "mine" : "home");
  const [uploadPct, setUploadPct] = useState(null); // null = not uploading
  const [uploadError, setUploadError] = useState(null);
  const { data, error } = useRecipe(recipeId);
  const done = data?.status === "DONE";
  const [myRecipes, setMyRecipes] = useState(loadRecipes);

  // Remember every recipe this person uploads or opens, and keep its title/status fresh.
  useEffect(() => {
    if (!recipeId || !data) return;
    setMyRecipes(rememberRecipe(recipeId, { name, status: data.status, title: data.recipe?.title }));
  }, [recipeId, data, name]);

  // When the recipe finishes while you're watching progress, show it.
  useEffect(() => {
    if (done && view === "processing") {
      setView(wantedTab.current);
      wantedTab.current = "recipe";
    }
  }, [done, view]);

  // Browser back/forward.
  useEffect(() => {
    const onPop = () => {
      const { id, name } = readUrl();
      setRecipeId(id);
      setName(name);
      setView(id ? "processing" : "home");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  async function handleFile(file) {
    setUploadError(null);
    try {
      setUploadPct(0);
      const { recipeId, upload } = await createRecipe(file); // 1. tracking slip + pass
      await uploadFile(upload, file, setUploadPct);          // 2. file -> S3 directly
      writeUrl(recipeId, name);                              // 3. remember it in the URL
      setMyRecipes(rememberRecipe(recipeId, { name }));      //    and in "My recipes"
      setRecipeId(recipeId);
      setView("processing");
    } catch (e) {
      setUploadError(e.message);
    } finally {
      setUploadPct(null);
    }
  }

  function openRecipe(id, byName = name) {
    setName(byName);
    writeUrl(id, byName);
    setRecipeId(id);
    setView("processing"); // flips to "recipe" as soon as data arrives
  }

  function changeName(newName) {
    setName(newName);
    if (recipeId) window.history.replaceState(null, "", `?r=${recipeId}&by=${encodeURIComponent(newName)}`);
  }

  const enabled = (tab) => !tab.needs || (tab.needs === "recipe" ? !!recipeId : done);
  const shared = { data, name };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setView("home")}>
          <span className="logo">a.</span>
          <span>
            <b>andaaz se</b>
            <small>Recipes that were never written down.</small>
          </span>
        </button>
        <nav className="tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              className={view === t.key ? "active" : ""}
              disabled={!enabled(t)}
              onClick={() => setView(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <span className="made-for"><Heart width={15} height={15} /> Made for {name}</span>
      </header>

      <div className="content">
        {view === "home" && (
          <Home name={name} onName={changeName} onFile={handleFile} onSample={openRecipe}
                uploadPct={uploadPct} error={uploadError} />
        )}
        {view === "processing" && <Processing {...shared} error={error} onHome={() => setView("home")} />}
        {view === "recipe" && done && <RecipeView {...shared} onCook={() => setView("cook")} />}
        {view === "cook" && done && <CookMode {...shared} onExit={() => setView("recipe")} />}
        {view === "keep" && done && <KeepPass {...shared} />}
        {view === "mine" && (
          <MyRecipes recipes={myRecipes} onOpen={openRecipe} onHome={() => setView("home")}
                     onForget={(id) => setMyRecipes(forgetRecipe(id))} />
        )}
      </div>

      <footer className="footer">
        <div className="footer-row">
          <div>
            <span className="eyebrow">From her kitchen</span>
            <b className="dots">Listen <i>•</i> Understand <i>•</i> Write</b>
            <p>Words and hands, kept together.</p>
          </div>
          <div className="hood">
            <span className="eyebrow">Under the hood</span>
            Amazon S3 <i>→</i> Amazon Transcribe · Hindi <i>→</i> Strands agent on Amazon Bedrock
            <i>→</i> Your recipe
          </div>
        </div>
        <div className="footer-row small">
          <b>Andaaz Se</b>
          <span>Your family recipes stay yours.</span>
        </div>
      </footer>
    </div>
  );
}
