"""
app/agents/database.py
----------------------
DatabaseAgent — Generates database schema in strict JSON.

Output:
{
  "database": {
    "type": "NoSQL",
    "tables_or_collections": [
      {"name": "users", "fields": ["user_id", "email", "created_at"]},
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
    "beginner":  "Simple schemas. Explain why each collection/table exists in the description fields. Avoid complex joins.",
    "standard":  "Realistic schemas with meaningful field names. Justify SQL vs NoSQL per service.",
    "advanced":  "Include partition keys, compound indexes, denormalization rationale, consistency trade-offs.",
}

_PROMPT = """\
You are a principal database architect.

System: {prompt}
Mode: {mode} — {mode_hint}

Architecture overview:
{arch_overview}

Design the complete database schema for this system.

Return ONLY a valid JSON object — no explanation, no markdown, no code fences.

JSON structure:
{{
  "database": {{
    "type": "<overall database strategy, e.g. 'Hybrid SQL + NoSQL', 'NoSQL', 'SQL'>",
    "tables_or_collections": [
      {{
        "name": "<table or collection name>",
        "fields": ["<field1 (type)>", "<field2 (type)>", "..."]
      }}
    ]
  }}
}}

Requirements:
- Include schemas for ALL major services in {prompt}
- At least 6 tables/collections
- Field names should include type hints, e.g. "user_id (UUID)", "created_at (timestamp)", "is_active (boolean)"
- Include index hints as extra fields, e.g. "INDEX: email", "PARTITION KEY: user_id"
- Match the databases actually used by {prompt} at scale (e.g. Cassandra for Netflix, PostgreSQL for user data)

Output ONLY the JSON, nothing else.
"""


class DatabaseAgent:
    name = "DatabaseAgent"

    def run(self, prompt: str, arch_overview: str, mode: str = "standard") -> dict:
        """
        Args:
            prompt:       Original user input
            arch_overview: Architecture overview string from ArchitectureAgent
            mode:         "beginner" | "standard" | "advanced"

        Returns:
            dict with key: database
        """
        llm_prompt = _PROMPT.format(
            prompt=prompt,
            mode=mode,
            mode_hint=_MODE_HINTS.get(mode, _MODE_HINTS["standard"]),
            arch_overview=arch_overview[:1200],  # cap context length
        )
        raw = generate(llm_prompt, max_tokens=1200)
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
