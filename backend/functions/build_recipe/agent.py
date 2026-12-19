"""
The Strands agent: transcript in, structured Recipe out.

How a Strands agent works (the "agent loop"):
  1. We send the model: system prompt + transcript + the list of tools
     + the Recipe schema it must finish with.
  2. The model either answers, or asks to call a tool
     (e.g. lookup_desi_measure("ek katori")).
  3. Strands runs that Python function and sends the result back.
  4. Repeat until the model fills in the Recipe schema.
     Pydantic validates it; if it's invalid, the model is asked to fix it.

The model is chosen by environment variables, so switching from Claude on
Amazon Bedrock to the backup provider is a config change, not a code change:
  MODEL_PROVIDER = bedrock | anthropic
  MODEL_ID       = e.g. deepseek.v3.2 (DeepSeek V3.2 on Amazon Bedrock)
"""
import os

from strands import Agent

from models import Recipe
from tools import make_tools
from transcript import Transcript

SYSTEM_PROMPT = """\
You are "Andaaz Se", a patient kitchen helper. You turn a grandmother's (Nani's) spoken
cooking commentary into a recipe that a nervous first-time cook can follow exactly.

The transcript comes from Amazon Transcribe (Hindi model). Nani speaks Hindi/Hinglish.
Words marked (?) had low recognition confidence and may be mis-heard (e.g. "भनो" is
probably "भूनो" = roast). Use common sense about cooking to recover the intended word.

Rules:
1. Never invent precision. Each ingredient and step gets a certainty:
   - "clear": Nani said a plain amount or action ("दो कप पानी" = 2 cups water).
     If she gave NO amount (e.g. "इलायची भी डाल देना"), it is NOT clear: use
     "estimated" with amount "to taste" and suggest a starting amount in the note.
   - "estimated": you converted a desi measure (katori, chammach, thoda sa...).
     ALWAYS call lookup_desi_measure for these (including "thoda sa") instead of
     guessing, and put its estimate in the amount.
   - "watch": Nani SHOWED it ("इतनी चीनी" = this much sugar). Call
     find_gesture_moments once, give these items certainty "watch", the timestamp,
     and a watch_hint saying what to look at in the video.
2. Copy Nani's original words into nani_said, and use the transcript's timestamps
   (in seconds) for timestamp_sec.
3. Keep her sensory cues ("जब तक खुशबू न आये" = until it smells fragrant) in done_when.
   They matter more than timers.
4. If a word is unclear or marked (?), call get_transcript_window to check it.
5. Write instructions in simple English. Keep Indian ingredient names in brackets,
   e.g. "Semolina (suji)".
6. Put anything still unclear into questions_for_nani instead of guessing.
7. Only include what Nani actually said or clearly implied. Do not add ingredients or
   steps from your own knowledge of the dish.
"""


def build_model():
    """Pick the AI model from environment variables (the 'switch')."""
    provider = os.environ.get("MODEL_PROVIDER", "bedrock")
    model_id = os.environ.get("MODEL_ID", "deepseek.v3.2")

    if provider == "bedrock":
        from strands.models.bedrock import BedrockModel
        return BedrockModel(
            model_id=model_id,                 # an inference profile, see template.yaml
            region_name=os.environ.get("AWS_REGION", "ap-southeast-2"),
            temperature=0.2,                   # low = consistent, less "creative"
            max_tokens=4000,
        )
    if provider == "anthropic":                # backup if Bedrock stays blocked
        from strands.models.anthropic import AnthropicModel
        return AnthropicModel(
            client_args={"api_key": os.environ["ANTHROPIC_API_KEY"]},
            model_id=model_id,
            max_tokens=4000,
            params={"temperature": 0.2},
        )
    raise ValueError(f"Unknown MODEL_PROVIDER: {provider}")


def build_recipe(transcript: Transcript) -> Recipe:
    agent = Agent(
        model=build_model(),
        system_prompt=SYSTEM_PROMPT,
        tools=make_tools(transcript),
        callback_handler=None,                 # don't stream tokens to stdout/logs
    )
    prompt = (
        f"Here is Nani's recording ({transcript.duration:.0f} seconds), one line per "
        f"sentence with [start-end] times:\n\n{transcript.as_timestamped_text()}\n\n"
        "Turn it into the recipe."
    )
    result = agent(prompt, structured_output_model=Recipe)
    return result.structured_output
