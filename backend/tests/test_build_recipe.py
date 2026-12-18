"""Unit tests for the parts of checkpoint 3 that don't need an AI model.
Run from backend/:  .venv/bin/python -m pytest tests -q
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "functions" / "build_recipe"))

import pytest  # noqa: E402

from models import Recipe  # noqa: E402
from tools import find_desi_measure, make_tools  # noqa: E402
from transcript import Transcript, fmt_time  # noqa: E402


@pytest.fixture
def transcript():
    data = json.loads((ROOT / "samples" / "transcript_nani_suji_halwa.json").read_text())
    return Transcript.from_transcribe_json(data)


def test_parses_words_with_times(transcript):
    assert transcript.words[0].text == "बेटा"
    assert transcript.words[0].start == pytest.approx(0.039)
    assert 14 < transcript.duration < 16


def test_punctuation_ends_lines(transcript):
    assert transcript.lines[0][-1].text.endswith("।")


def test_low_confidence_word_is_marked(transcript):
    assert "कटोरी(?)" in transcript.as_timestamped_text()


def test_fmt_time():
    assert fmt_time(75.3) == "1:15.3"


@pytest.mark.parametrize("phrase,unit", [
    ("ek katori", "katori (small steel bowl)"),
    ("चुटकी भर नमक", "pinch"),
    ("chhota chammach", "small spoon"),     # longest alias wins over plain 'chammach'
    ("थोड़ा सा घी", "a little"),
])
def test_desi_measures(phrase, unit):
    assert find_desi_measure(phrase)["unit"] == unit


def test_no_partial_word_matches():
    assert find_desi_measure("kitna") is None   # 'itna' must not match inside 'kitna'


def test_gesture_tool_finds_itni(transcript):
    _, _, find_gesture_moments = make_tools(transcript)
    assert "इतनी" in find_gesture_moments()


def test_window_tool_shows_confidence(transcript):
    get_window, _, _ = make_tools(transcript)
    assert "कटोरी  (confidence 0.02)" in get_window(start_sec=3.5, end_sec=4.5)


def test_recipe_schema_rejects_bad_certainty():
    with pytest.raises(ValueError):
        Recipe.model_validate({
            "title": "x", "summary": "x", "steps": [],
            "ingredients": [{"name": "Sugar", "amount": "1 cup", "nani_said": "itni", "certainty": "maybe"}],
        })
