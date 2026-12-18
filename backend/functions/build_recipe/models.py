"""
The exact shape of a recipe. The AI MUST answer in this shape.

Strands converts these Pydantic classes into a JSON schema and hands it to
the model as a "tool" it has to call. Every Field(description=...) below is
read by the model, so these descriptions are instructions too.
If the model's answer doesn't fit (missing field, wrong type), Pydantic
rejects it and Strands asks the model to fix it. The frontend can therefore
rely on this structure every time.

The heart of the product is `certainty`: we never pretend Nani's
"andaaz se" is precise. Each ingredient and step says how sure we are.
"""
from enum import Enum

from pydantic import BaseModel, Field


class Certainty(str, Enum):
    CLEAR = "clear"            # ✅ Nani said it plainly ("2 cup paani")
    ESTIMATED = "estimated"    # 🟡 we converted a desi measure ("ek katori" ≈ 150 g)
    WATCH = "watch"            # 🔴 she SHOWED it ("itni cheeni"): watch the video here


class Ingredient(BaseModel):
    name: str = Field(description="Ingredient name in simple English, e.g. 'Semolina (suji)'.")
    amount: str = Field(
        description="Best usable amount for a first-timer, e.g. '1 katori ≈ 150 g (¾ cup)'. "
                    "If unknown, say 'see video' or 'to taste'. Never invent false precision."
    )
    nani_said: str = Field(description="The exact words Nani used for this amount, copied from the transcript.")
    certainty: Certainty
    note: str | None = Field(default=None, description="Short helpful note, e.g. why it is estimated.")
    timestamp_sec: float | None = Field(
        default=None, description="Second in the video where Nani mentions it (from the transcript)."
    )


class Step(BaseModel):
    number: int
    instruction: str = Field(description="One clear action in simple English a first-timer can follow.")
    nani_said: str = Field(description="The original transcript words this step comes from.")
    certainty: Certainty
    done_when: str | None = Field(
        default=None,
        description="Sensory cue that tells you the step is finished, e.g. 'until it smells nutty "
                    "and turns light golden'. Nani's cues matter more than timers.",
    )
    timestamp_sec: float | None = Field(default=None, description="Second in the video where this step starts.")
    watch_hint: str | None = Field(
        default=None, description="Only when certainty is 'watch': what to look at in the video."
    )


class Recipe(BaseModel):
    title: str = Field(description="Dish name in English, e.g. 'Suji Halwa (Semolina Pudding)'.")
    title_local: str | None = Field(default=None, description="Dish name as Nani says it, e.g. 'सूजी का हलवा'.")
    summary: str = Field(description="One warm sentence describing the dish.")
    servings: str | None = Field(default=None, description="Rough servings estimate, or null if unclear.")
    ingredients: list[Ingredient]
    steps: list[Step]
    nani_tips: list[str] = Field(
        default_factory=list, description="Wisdom or tricks Nani shares that are not a step themselves."
    )
    questions_for_nani: list[str] = Field(
        default_factory=list,
        description="Things that stayed unclear and are worth asking Nani next time, e.g. "
                    "'How big is your katori?'. Keep to the genuinely unclear ones.",
    )
