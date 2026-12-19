// Everything that talks to our AWS backend lives here.
// The screens call these three functions and never deal with URLs or HTTP.

const API = import.meta.env.VITE_API_URL; // set in .env, baked in at build time

// File types our create_upload Lambda accepts (must match its ALLOWED_TYPES).
export const ACCEPTED_TYPES = [
  "video/mp4", "video/webm", "audio/mp4", "audio/x-m4a", "audio/mpeg",
  "audio/wav", "audio/x-wav", "audio/ogg", "audio/flac",
];

// 1. POST /recipes -> { recipeId, upload: { url, fields } }
//    Creates the tracking slip and gets a 5-minute pass to upload to S3.
export async function createRecipe(file) {
  const res = await fetch(`${API}/recipes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fileName: file.name, contentType: file.type }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `Could not start (HTTP ${res.status})`);
  return body;
}

// 2. Upload the file STRAIGHT to S3 with the pass (it never goes through Lambda).
//    XMLHttpRequest instead of fetch because only XHR reports upload progress.
export function uploadFile(upload, file, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(upload.fields).forEach(([k, v]) => form.append(k, v)); // the pass
    form.append("file", file); // S3 requires the file to be the LAST field

    const xhr = new XMLHttpRequest();
    xhr.open("POST", upload.url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status === 204 ? resolve() : reject(new Error(`Upload refused by S3 (HTTP ${xhr.status})`));
    xhr.onerror = () => reject(new Error("Network error while uploading"));
    xhr.send(form);
  });
}

// 3. GET /recipes/{id} -> { status, contentType, videoUrl?, recipe?, transcript?, error? }
export async function getRecipe(recipeId) {
  const res = await fetch(`${API}/recipes/${recipeId}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}
