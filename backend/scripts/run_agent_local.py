"""Run the recipe agent on your laptop against a saved Transcribe JSON.
No upload, no deploy: the fastest way to tweak the prompt or try a model.

Usage (from backend/):
  .venv/bin/python scripts/run_agent_local.py samples/transcript_nani_suji_halwa.json
  MODEL_PROVIDER=anthropic MODEL_ID=claude-haiku-5-5 ANTHROPIC_API_KEY=... \
      .venv/bin/python scripts/run_agent_local.py samples/transcript_nani_suji_halwa.json
"""
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "functions" / "build_recipe"))

from agent import build_recipe  # noqa: E402
from transcript import Transcript  # noqa: E402

transcript = Transcript.from_transcribe_json(json.loads(pathlib.Path(sys.argv[1]).read_text()))
print(transcript.as_timestamped_text(), "\n")
started = time.time()
recipe = build_recipe(transcript)
print(json.dumps(recipe.model_dump(mode="json"), ensure_ascii=False, indent=2))
print(f"\n(built in {time.time() - started:.1f}s)")
