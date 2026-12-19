// "My recipes" without login: a small list kept in this browser's localStorage.
//
// localStorage = a key-value store every browser keeps per website. It survives
// closing the tab or restarting the computer, but it is per browser/device and
// is lost if the user clears site data. The recipes themselves live in DynamoDB;
// here we only remember WHICH recipe IDs belong to this person.
//
// Stored as JSON under one key:
//   [{ id, name, title, status, addedAt }, ...]  newest first

const KEY = "andaaz-se.my-recipes";
const MAX = 50;

export function loadRecipes() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return []; // corrupted or blocked storage: behave as empty, never crash
  }
}

function save(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Private mode / storage full: the app still works, the list just isn't kept.
  }
  return list;
}

// Add a recipe, or update what we know about it (title, status, name).
export function rememberRecipe(id, fields) {
  const list = loadRecipes();
  const existing = list.find((r) => r.id === id);
  if (existing) {
    const updated = { ...existing, ...fields };
    if (JSON.stringify(updated) === JSON.stringify(existing)) return list; // nothing changed
    return save(list.map((r) => (r.id === id ? updated : r)));
  }
  return save([{ id, addedAt: Date.now(), ...fields }, ...list]);
}

export function forgetRecipe(id) {
  return save(loadRecipes().filter((r) => r.id !== id));
}
