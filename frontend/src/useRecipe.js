import { useEffect, useState } from "react";
import { getRecipe } from "./api";

const POLL_MS = 3000;

// Fetch a recipe and keep polling every 3 s until it is DONE or FAILED.
// Lives in App, so every tab (Processing, Recipe, Cook mode, Keep) shares one copy.
export function useRecipe(recipeId) {
  const [state, setState] = useState({ id: null, data: null, error: null });

  useEffect(() => {
    if (!recipeId) return;
    let stopped = false;
    let timer;

    async function poll() {
      try {
        const data = await getRecipe(recipeId);
        if (stopped) return;
        setState({ id: recipeId, data, error: null });
        if (data.status === "DONE" || data.status === "FAILED") return; // finished: stop polling
      } catch (e) {
        if (stopped) return;
        if (/not found|Invalid/i.test(e.message)) {
          setState({ id: recipeId, data: null, error: "We couldn't find that recipe." });
          return;
        }
        // Anything else (e.g. a network blip): just try again next tick.
      }
      timer = setTimeout(poll, POLL_MS);
    }

    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [recipeId]);

  // Ignore results that belong to a previous recipe while the new one loads.
  return state.id === recipeId ? state : { data: null, error: null };
}
