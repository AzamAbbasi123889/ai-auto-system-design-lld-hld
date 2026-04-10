"""
app/utils/llm.py
----------------
Unified LLM utility with two providers:
  - "local"  → Google flan-t5-base via Hugging Face Transformers
  - "groq"   → Groq Cloud API (llama-3.1-8b-instant)

Set LLM_PROVIDER in your .env file.
"""

import os
import logging
from functools import lru_cache
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "groq").lower()
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
LOCAL_MODEL_NAME = os.getenv("LOCAL_MODEL_NAME", "google/flan-t5-base")
LOCAL_MAX_NEW_TOKENS = int(os.getenv("LOCAL_MAX_NEW_TOKENS", "512"))


# ---------------------------------------------------------------------------
# Local (Hugging Face) provider
# ---------------------------------------------------------------------------

@lru_cache(maxsize=1)
def _get_local_pipeline():
    """Load flan-t5 pipeline once and cache it."""
    try:
        from transformers import pipeline
        logger.info(f"Loading local model: {LOCAL_MODEL_NAME} ...")
        pipe = pipeline(
            "text2text-generation",
            model=LOCAL_MODEL_NAME,
            max_new_tokens=LOCAL_MAX_NEW_TOKENS,
        )
        logger.info("Local model loaded successfully.")
        return pipe
    except Exception as e:
        logger.error(f"Failed to load local model: {e}")
        raise


def _generate_local(prompt: str, max_tokens: int = 512) -> str:
    pipe = _get_local_pipeline()
    result = pipe(prompt, max_new_tokens=max_tokens)
    return result[0]["generated_text"].strip()


# ---------------------------------------------------------------------------
# Groq provider
# ---------------------------------------------------------------------------

def _generate_groq(prompt: str, max_tokens: int = 1024) -> str:
    if not GROQ_API_KEY:
        raise ValueError(
            "GROQ_API_KEY is not set. Add it to your .env file or switch LLM_PROVIDER=local"
        )
    from groq import Groq

    client = Groq(api_key=GROQ_API_KEY)
    completion = client.chat.completions.create(
        model=GROQ_MODEL,
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a senior principal engineer at a top tech company. "
                    "You specialize in large-scale distributed system design, "
                    "particularly for high-traffic consumer applications. "
                    "Your answers are always technically precise, structured with "
                    "bullet points and sections, and mirror the depth expected in "
                    "FAANG system design interviews."
                ),
            },
            {"role": "user", "content": prompt},
        ],
        temperature=0.4,
        max_tokens=max_tokens,
    )
    return completion.choices[0].message.content.strip()


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def generate(prompt: str, max_tokens: int = 1024) -> str:
    """
    Generate text from the configured LLM provider.

    Args:
        prompt: The input prompt string.
        max_tokens: Maximum tokens to generate.

    Returns:
        Generated text as a string.
    """
    if LLM_PROVIDER == "local":
        return _generate_local(prompt, max_tokens=min(max_tokens, LOCAL_MAX_NEW_TOKENS))
    elif LLM_PROVIDER == "groq":
        return _generate_groq(prompt, max_tokens=max_tokens)
    else:
        raise ValueError(f"Unknown LLM_PROVIDER: '{LLM_PROVIDER}'. Use 'local' or 'groq'.")
