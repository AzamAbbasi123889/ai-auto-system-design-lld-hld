"""
app/agents/architecture.py
--------------------------
ArchitectureAgent — Generates the architecture overview text.

Output (strict JSON):
{
  "architecture": {
    "overview": "High-level description of the system architecture..."
  }
}
"""

import json
import logging
from app.utils.llm import generate

logger = logging.getLogger(__name__)

_MODE_HINTS = {
    "beginner":  "Explain with step-by-step plain English. Avoid deep jargon.",
    "standard":  "Production-level detail: services, APIs, request flows, tech stack justifications.",
    "advanced":  "Deep dive: gRPC vs REST, sync vs async, service mesh, multi-region topology, consistency guarantees.",
}

_PROMPT = """\
You are a principal software architect at a top tech company.

System: {prompt}
Mode: {mode} — {mode_hint}

System components already identified:
{components_summary}

Write a comprehensive architecture overview for this system.

Return ONLY a valid JSON object — no explanation, no markdown, no code fences.

JSON structure:
{{
  "architecture": {{
    "overview": "<A rich, multi-paragraph technical overview covering: architectural pattern (microservices/event-driven/etc), primary request flows for the key user journey, inter-service communication (sync REST vs async Kafka), key infrastructure choices (API Gateway type, CDN strategy, LB algorithm), and deployment model. Should be 200-400 words. Be specific to {prompt}.>"
  }}
}}

Output ONLY the JSON, nothing else.
"""


class ArchitectureAgent:
    name = "ArchitectureAgent"

    def run(self, prompt: str, components: list, mode: str = "standard") -> dict:
        """
        Args:
            prompt:     Original user input
            components: List of component dicts from PlannerAgent
            mode:       "beginner" | "standard" | "advanced"

        Returns:
            dict with key: architecture.overview
        """
        components_summary = "\n".join(
            f"- {c.get('name', '')}: {c.get('description', '')}"
            for c in components
        ) if components else "No components provided."

        llm_prompt = _PROMPT.format(
            prompt=prompt,
            mode=mode,
            mode_hint=_MODE_HINTS.get(mode, _MODE_HINTS["standard"]),
            components_summary=components_summary,
        )
        raw = generate(llm_prompt, max_tokens=1000)
        return _parse_json(raw, agent=self.name)


def _parse_json(raw: str, agent: str) -> dict:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(l for l in lines if not l.strip().startswith("```")).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        logger.error(f"[{agent}] JSON parse error: {e}\nRaw:\n{raw[:500]}")
        return {}
