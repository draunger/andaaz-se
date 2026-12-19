"""Speak text in the user's cloned voice with XTTS-v2 (runs locally, nothing uploaded).

Usage:  .venv-tts/bin/python clone_voice.py <scenes.json> <out_dir>
scenes.json = [{"id": "01_hook", "text": "..."}, ...]  -> out_dir/01_hook.wav ...
"""
import json
import os
import pathlib
import sys

os.environ.setdefault("COQUI_TOS_AGREED", "1")  # XTTS-v2: Coqui Public Model License (non-commercial)

import torch  # noqa: E402
from TTS.api import TTS  # noqa: E402

HERE = pathlib.Path(__file__).parent
REFS = [str(p) for p in sorted((HERE / "voice").glob("ref*.wav"))]  # the user's voice samples

scenes = json.loads(pathlib.Path(sys.argv[1]).read_text())
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

device = "mps" if torch.backends.mps.is_available() else "cpu"
tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2")
try:
    tts.to(device)
except Exception:  # some ops aren't on Apple GPU yet: CPU is slower but always works
    device = "cpu"
print(f"device={device}, references={len(REFS)}")

for scene in scenes:
    path = out / f"{scene['id']}.wav"
    if path.exists():
        continue  # already made: re-runs only redo missing scenes
    tts.tts_to_file(
        text=scene["text"],
        speaker_wav=REFS,
        language=scene.get("lang", "en"),
        file_path=str(path),
        temperature=0.6,         # lower = steadier, less "wobbly" delivery
        split_sentences=True,
    )
    print("made", path.name)
