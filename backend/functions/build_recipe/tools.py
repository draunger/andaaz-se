"""
Tools the agent can call while it works out the recipe.

A "tool" is a normal Python function. @tool reads its docstring and type
hints and describes it to the model ("there is a function called
lookup_desi_measure, it takes a phrase..."). The model decides WHEN to call
which tool; Strands runs the function and sends the result back to it.

Why tools instead of one big prompt?
  * Facts come from code, not the model's imagination: desi-measure
    conversions come from our table, so every recipe uses the same numbers.
  * The model can zoom in: it gets the whole transcript up front, but can
    look at any moment word-by-word with confidence scores.

make_tools() builds the tools around ONE transcript (a closure), so each
Lambda run has tools that only see that recipe's words.
"""
import re

from strands import tool

from transcript import Transcript, fmt_time

# ---------------------------------------------------------------------------
# Desi kitchen measures -> metric estimates.
# Each entry: the words people say (Roman + Devanagari), and what we convert to.
# Values are typical Indian household sizes; they are ESTIMATES by nature,
# which is exactly why the agent marks them 🟡.
# ---------------------------------------------------------------------------
DESI_MEASURES = [
    {"aliases": ["katori", "katoree", "कटोरी", "कटोरा"],
     "unit": "katori (small steel bowl)", "estimate": "≈ 150 ml ≈ ¾ cup (≈ 120-150 g semolina/flour, ≈ 150 g sugar)"},
    {"aliases": ["chhota chammach", "chota chammach", "chhoti chammach", "छोटा चम्मच", "छोटी चम्मच"],
     "unit": "small spoon", "estimate": "≈ 1 teaspoon (5 ml)"},
    {"aliases": ["bada chammach", "bada chamach", "बड़ा चम्मच"],
     "unit": "big spoon", "estimate": "≈ 1 tablespoon (15 ml)"},
    {"aliases": ["chammach", "chamach", "chamcha", "चम्मच", "चमच", "चम्मच भर"],
     "unit": "spoon", "estimate": "≈ 1 tablespoon (15 ml); ask if she means a small spoon (5 ml)"},
    {"aliases": ["chutki", "chutki bhar", "चुटकी", "चुटकी भर"],
     "unit": "pinch", "estimate": "≈ ⅛ teaspoon"},
    {"aliases": ["mutthi", "mutthi bhar", "muththi", "मुट्ठी", "मुट्ठी भर"],
     "unit": "fistful", "estimate": "≈ ⅓ cup (≈ 40 g flour or nuts)"},
    {"aliases": ["glass", "gilaas", "ग्लास", "गिलास"],
     "unit": "drinking glass", "estimate": "≈ 250 ml"},
    {"aliases": ["cup", "kap", "कप"],
     "unit": "cup", "estimate": "≈ 200-240 ml (Indian tea cups are often ~150 ml)"},
    {"aliases": ["thoda sa", "thoda", "thodi si", "thodi", "थोड़ा सा", "थोड़ा", "थोड़ी सी", "थोड़ी"],
     "unit": "a little", "estimate": "context-dependent: ≈ 1-2 tbsp for ghee/oil, ≈ ¼ tsp for spices"},
    {"aliases": ["zyada", "jyada", "ज़्यादा", "ज्यादा"],
     "unit": "a lot / extra", "estimate": "no fixed amount: say 'generous' and mark as estimated"},
    {"aliases": ["andaaz se", "andaze se", "andaaz", "अंदाज़ से", "अंदाज से", "अंदाज़ा"],
     "unit": "by feel", "estimate": "no number exists: write 'to taste' and add a question for Nani"},
    {"aliases": ["swaad anusaar", "swad anusar", "स्वाद अनुसार", "स्वादानुसार"],
     "unit": "to taste", "estimate": "to taste"},
]

# Words that mean "this much / like this": Nani is SHOWING, not saying.
GESTURE_WORDS = [
    "itna", "itni", "itne", "aisa", "aise", "aisi", "yahan tak", "is tarah", "dekho", "yeh wala",
    "इतना", "इतनी", "इतने", "ऐसा", "ऐसे", "ऐसी", "यहाँ तक", "यहां तक", "इस तरह", "देखो", "ये वाला",
]


def _tokens(text: str) -> list[str]:
    """'Itni cheeni.' -> ['itni', 'cheeni']"""
    return re.sub(r"[।.,!?॥]", " ", text).lower().split()


def _contains_phrase(text_tokens: list[str], phrase: str) -> bool:
    """Whole-word match, so 'itna' does NOT match inside 'kitna' (how much?)."""
    want = phrase.lower().split()
    n = len(want)
    return any(text_tokens[i:i + n] == want for i in range(len(text_tokens) - n + 1))


def find_desi_measure(phrase: str) -> dict | None:
    """Pure function (also used by unit tests): longest matching alias wins,
    so 'chhota chammach' beats 'chammach'."""
    tokens = _tokens(phrase)
    best, best_len = None, 0
    for entry in DESI_MEASURES:
        for alias in entry["aliases"]:
            if _contains_phrase(tokens, alias) and len(alias) > best_len:
                best, best_len = entry, len(alias)
    return best


def make_tools(transcript: Transcript) -> list:
    """Build the agent's tools for ONE transcript."""

    @tool
    def get_transcript_window(start_sec: float, end_sec: float) -> str:
        """Read the transcript word-by-word between two times, with Amazon Transcribe's
        confidence for each word (0-1). Use it to double-check unclear or low-confidence
        words, e.g. a quantity marked (?).

        Args:
            start_sec: Start of the window in seconds.
            end_sec: End of the window in seconds.
        """
        words = transcript.window(start_sec, end_sec)
        if not words:
            return f"No speech between {fmt_time(start_sec)} and {fmt_time(end_sec)}."
        return "\n".join(
            f"{fmt_time(w.start)}  {w.text}  (confidence {w.confidence:.2f})" for w in words
        )

    @tool
    def lookup_desi_measure(phrase: str) -> str:
        """Convert an Indian home-kitchen measure (katori, chammach, chutki, mutthi, glass,
        thoda sa, andaaz se...) to a metric estimate. Always use this instead of guessing
        a conversion yourself, so every recipe uses consistent numbers.

        Args:
            phrase: The measure as said, in Roman or Devanagari, e.g. 'ek katori' or 'चुटकी भर'.
        """
        entry = find_desi_measure(phrase)
        if entry is None:
            return (f"'{phrase}' is not a known desi measure. If it is a plain number/unit "
                    "(e.g. '2 cup'), use it as said; otherwise mark the amount as estimated.")
        return f"'{phrase}' = {entry['unit']}: {entry['estimate']}"

    @tool
    def find_gesture_moments() -> str:
        """Find moments where Nani SHOWS an amount or texture instead of saying it
        ('itni cheeni', 'aise chalao', 'yahan tak'). Ingredients or steps at these moments
        should get certainty 'watch' with a timestamp so the cook can watch the video there.
        """
        hits = []
        for line in transcript.lines:
            tokens = _tokens(" ".join(w.text for w in line))
            found = [g for g in GESTURE_WORDS if _contains_phrase(tokens, g)]
            if found:
                hits.append(f"{Transcript.format_line(line)}   <- gesture word(s): {', '.join(found)}")
        return "\n".join(hits) if hits else "No gesture words found: every amount was spoken."

    return [get_transcript_window, lookup_desi_measure, find_gesture_moments]
