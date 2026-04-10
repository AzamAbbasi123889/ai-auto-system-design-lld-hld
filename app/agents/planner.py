"""
app/agents/planner.py
---------------------
PlannerAgent — Generates the system title and architecture components list.

Output (strict JSON):
{
  "title": "Netflix System Design",
  "architecture": {
    "components": [
      {"name": "API Gateway", "description": "..."},
      ...
    ]
  }
}
"""

import json
import logging
from app.utils.llm import generate

logger = logging.getLogger(__name__)

_MODE_HINTS = {
    "beginner":  "Use simple language. Explain each component in one plain sentence.",
    "standard":  "Production-level components. Be concise and technically accurate.",
    "advanced":  "Include internal sub-systems, edge services, and platform-specific components used at FAANG scale.",
}

_PROMPT = """\
You are a senior systems architect. Decompose the following system into its core components.

System: {prompt}
Mode: {mode} — {mode_hint}

Return ONLY a valid JSON object. No explanation, no markdown, no code fences — ONLY JSON.

JSON structure:
{{
  "title": "<descriptive system name, e.g. Netflix Streaming Platform>",
  "architecture": {{
    "components": [
      {{"name": "<component name>", "description": "<one sentence role description>"}},
      ...
    ]
  }}
}}

Requirements:
- Include at least 8 components
- Must include: Client Apps, API Gateway, Load Balancer, CDN, at least 3 core microservices specific to {prompt}, Cache layer, Message Queue, and primary data stores
- Component names must be specific to {prompt} (e.g. "Video Streaming Service" not just "Service")
- Output ONLY the JSON object, nothing else
"""


class PlannerAgent:
    name = "PlannerAgent"

    def run(self, prompt: str, mode: str = "standard") -> dict:
        """
        Returns:
            dict with keys: title, architecture.components
        """
        llm_prompt = _PROMPT.format(
            prompt=prompt,
            mode=mode,
            mode_hint=_MODE_HINTS.get(mode, _MODE_HINTS["standard"]),
        )
        raw = generate(llm_prompt, max_tokens=800)
        return _parse_json(raw, agent=self.name)


def _parse_json(raw: str, agent: str) -> dict:
    """Strip any accidental markdown fences and parse JSON."""
    text = raw.strip()
    # Remove ```json ... ``` fences if present
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(
            line for line in lines
            if not line.strip().startswith("```")
        ).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        logger.error(f"[{agent}] JSON parse error: {e}\nRaw output:\n{raw[:500]}")
        # Return a safe fallback
        return {}
