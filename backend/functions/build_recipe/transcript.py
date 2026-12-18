"""
Turns Amazon Transcribe's raw JSON into something easy to work with.

Transcribe gives us one entry per word, with numbers stored as strings:
    {"type": "pronunciation", "start_time": "1.08", "end_time": "1.559",
     "alternatives": [{"content": "कढ़ाई", "confidence": "0.644"}]}

We turn that into Word objects and group them into short timestamped
lines, so the AI agent reads:
    [0:01.1-0:04.2] फिर एक कटोरी(?) सूजी डालो
"(?)" marks a word Transcribe was unsure about, so the agent knows not
to trust it blindly.

No AI here: this is plain Python, so it is fast, free and unit-testable.
"""
from dataclasses import dataclass

LOW_CONFIDENCE = 0.5          # below this, we mark the word with (?)
SENTENCE_ENDS = {"।", ".", "?", "!", "॥"}
MAX_WORDS_PER_LINE = 20       # split very long sentences so timestamps stay useful


@dataclass
class Word:
    text: str
    start: float              # seconds from the start of the video
    end: float
    confidence: float

    def shown(self) -> str:
        return f"{self.text}(?)" if self.confidence < LOW_CONFIDENCE else self.text


def fmt_time(seconds: float) -> str:
    """75.3 -> '1:15.3' (what we show the agent and, later, the user)."""
    minutes, secs = divmod(seconds, 60)
    return f"{int(minutes)}:{secs:04.1f}"


class Transcript:
    def __init__(self, words: list[Word], full_text: str):
        self.words = words
        self.full_text = full_text
        self.lines = self._group_into_lines()

    # ---- building -------------------------------------------------------
    @classmethod
    def from_transcribe_json(cls, data: dict) -> "Transcript":
        results = data["results"]
        full_text = " ".join(t["transcript"] for t in results.get("transcripts", []))

        words: list[Word] = []
        for item in results.get("items", []):
            best = item["alternatives"][0]
            if item["type"] == "punctuation":
                # Punctuation has no timestamp: glue it onto the previous word
                # so we can still see where sentences end.
                if words:
                    words[-1].text += best["content"]
                continue
            words.append(Word(
                text=best["content"],
                start=float(item["start_time"]),
                end=float(item["end_time"]),
                confidence=float(best.get("confidence", 1.0)),
            ))
        return cls(words, full_text.strip())

    def _group_into_lines(self) -> list[list[Word]]:
        lines, current = [], []
        for word in self.words:
            current.append(word)
            if word.text[-1:] in SENTENCE_ENDS or len(current) >= MAX_WORDS_PER_LINE:
                lines.append(current)
                current = []
        if current:
            lines.append(current)
        return lines

    # ---- reading --------------------------------------------------------
    @property
    def is_empty(self) -> bool:
        return not self.words

    @property
    def duration(self) -> float:
        return self.words[-1].end if self.words else 0.0

    @staticmethod
    def format_line(line: list[Word]) -> str:
        text = " ".join(w.shown() for w in line)
        return f"[{fmt_time(line[0].start)}-{fmt_time(line[-1].end)}] {text}"

    def as_timestamped_text(self) -> str:
        """The whole transcript, one timestamped line per sentence."""
        return "\n".join(self.format_line(line) for line in self.lines)

    def window(self, start: float, end: float) -> list[Word]:
        """Words that overlap the time range [start, end]."""
        return [w for w in self.words if w.end >= start and w.start <= end]
