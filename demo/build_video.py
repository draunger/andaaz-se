"""Edit the demo video: footage + cloned-voice narration + burned-in captions.

Usage (from demo/):  .venv-tts/bin/python build_video.py
Needs: voice/narration/*.wav, footage/*.webm, slides/*.png   ->  andaaz-se-demo.mp4
"""
import json
import pathlib
import re
import subprocess

from PIL import Image, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).parent
BUILD = HERE / "build"
BUILD.mkdir(exist_ok=True)
W, H, FPS = 1920, 1080, 30
BG = "0xf3ece1"            # site background, used to pad 16:10 footage to 16:9
GAP = 0.5                  # seconds of breathing room after each narration line
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def run(*args):
    subprocess.run(args, check=True, capture_output=True)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout)


FIT = f"scale=1728:1080,pad={W}:{H}:(ow-iw)/2:0:color={BG},fps={FPS},format=yuv420p"


def still(png, seconds, out, zoom=0.00025):
    """A slide with a slow Ken Burns zoom."""
    frames = int(seconds * FPS)
    run("ffmpeg", "-y", "-loop", "1", "-i", str(png), "-vf",
        f"scale=2880:1800,zoompan=z='min(1+{zoom}*on,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        f":d={frames}:s=1728x1080:fps={FPS},pad={W}:{H}:(ow-iw)/2:0:color={BG},format=yuv420p",
        "-frames:v", str(frames), "-an", str(out))


def footage(src, seconds, out, start=0.0, length=None, speed=None):
    """A slice of screen recording, sped up/slowed to fill `seconds`; holds the last frame if short."""
    length = length or (duration(src) - start)
    speed = speed or max(1.0, length / seconds)   # only speed up; never slow below real time
    run("ffmpeg", "-y", "-ss", str(start), "-t", str(length), "-i", str(src), "-vf",
        f"setpts=PTS/{speed},{FIT},tpad=stop_mode=clone:stop_duration={seconds}",
        "-t", str(seconds), "-an", str(out))


def concat(parts, out):
    lst = BUILD / f"{out.stem}.txt"
    lst.write_text("".join(f"file '{p.resolve()}'\n" for p in parts))
    run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(out))


# ---------------------------------------------------------------- 1. audio
script = json.loads((HERE / "script.json").read_text())
lines = []          # (start, end, text) for captions
audio_parts, t = [], 0.0
for i, scene in enumerate(script):
    wav = HERE / "voice" / "narration" / f"{scene['id']}.wav"
    d = duration(wav)
    padded = BUILD / f"a{i}.wav"
    run("ffmpeg", "-y", "-i", str(wav), "-af", f"apad=pad_dur={GAP},loudnorm=I=-16:TP=-1.5",
        "-ar", "48000", "-ac", "2", str(padded))
    scene["dur"] = d + GAP
    # Captions: split into sentences, time each by its share of the characters.
    sentences = [s.strip() for s in re.split(r"(?<=[.!?:])\s+", scene["text"]) if s.strip()]
    total = sum(len(s) for s in sentences)
    pos = t
    for s in sentences:
        span = d * len(s) / total
        lines.append((pos, pos + span, s))
        pos += span
    audio_parts.append(padded)
    t += scene["dur"]
concat(audio_parts, BUILD / "narration.wav")

# ---------------------------------------------------------------- 2. video, scene by scene
F, S = HERE / "footage", HERE / "slides"
d = {s["id"]: s["dur"] for s in script}
upload_len = duration(F / "upload.webm")
v = []
plan = [
    lambda o: still(S / "title.png", d["01_hook"], o),
    lambda o: footage(F / "home.webm", d["02_what"], o, length=min(d["02_what"], duration(F / "home.webm"))),
    lambda o: footage(F / "upload.webm", d["03_upload"], o),        # ~2 min of real processing, sped up
    lambda o: footage(F / "recipe.webm", d["04_recipe"], o),
    lambda o: footage(F / "extras.webm", d["05_cook"], o),
    lambda o: still(S / "arch.png", d["06_arch"], o, zoom=0.00012),
    lambda o: still(S / "close.png", d["07_close"], o),
]
for i, make in enumerate(plan):
    out = BUILD / f"v{i}.mp4"
    make(out)
    v.append(out)
    print(f"scene {i + 1}: {duration(out):.1f}s")
concat(v, BUILD / "video.mp4")

# ---------------------------------------------------------------- 3. captions as image overlays
font = ImageFont.truetype(FONT, 38)
inputs, filters, last = [], [], "[0:v]"
for k, (a, b, text) in enumerate(lines):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    words, rows, row = text.split(), [], ""
    for w in words:                                   # wrap to ~1500 px
        trial = f"{row} {w}".strip()
        if draw.textlength(trial, font=font) > 1500 and row:
            rows.append(row)
            row = w
        else:
            row = trial
    rows.append(row)
    y = H - 70 - 52 * len(rows)
    width = max(draw.textlength(r, font=font) for r in rows)
    draw.rounded_rectangle(((W - width) / 2 - 24, y - 14, (W + width) / 2 + 24, y + 52 * len(rows) + 6),
                           radius=10, fill=(43, 29, 20, 215))
    for j, r in enumerate(rows):
        draw.text(((W - draw.textlength(r, font=font)) / 2, y + 52 * j), r, font=font, fill=(248, 243, 234, 255))
    png = BUILD / f"cap{k:02d}.png"
    img.save(png)
    inputs += ["-i", str(png)]
    nxt = f"[c{k}]"
    filters.append(f"{last}[{k + 1}:v]overlay=enable='between(t,{a:.2f},{b:.2f})'{nxt}")
    last = nxt

final = HERE / "andaaz-se-demo.mp4"
run("ffmpeg", "-y", "-i", str(BUILD / "video.mp4"), *inputs, "-i", str(BUILD / "narration.wav"),
    "-filter_complex", ";".join(filters), "-map", last, "-map", f"{len(lines) + 1}:a",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", str(final))
print(f"DONE {final} ({duration(final):.1f}s, {len(lines)} captions)")
