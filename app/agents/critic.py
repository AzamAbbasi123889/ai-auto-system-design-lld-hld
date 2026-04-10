"""
app/agents/critic.py
--------------------
CriticAgent — Reviews the design and returns tradeoffs, improvements, and Mermaid diagram.

Output (strict JSON):
{
  "tradeoffs": ["Chose NoSQL for flexibility but sacrifices ACID transactions", ...],
  "improvements": ["Add circuit breakers between services using Hystrix", ...],
  "mermaid_diagram": "graph TD\n  Client --> CDN\n  ..."
}
"""

import json
import logging
from app.utils.llm import generate

logger = logging.getLogger(__name__)

_MODE_HINTS = {
    "beginner":  "Frame trade-offs constructively. Use plain English, no jargon without explanation.",
    "standard":  "Balanced production-ready critique. Reference industry best practices.",
    "advanced":  "Reference CAP theorem, PACELC, fallacies of distributed computing. Compare to how Netflix/Uber solved this.",
}

_REVIEW_PROMPT = """\
You are a famed staff engineer conducting a system design review.

System: {prompt}
Mode: {mode} — {mode_hint}

Full system design so far:
Title: {title}
Components: {components_summary}
Architecture: {arch_overview}
Database type: {db_type}
Scaling methods: {scaling_methods}

Review this design. Return ONLY a valid JSON object — no explanation, no markdown, no code fences.

JSON structure:
{{
  "tradeoffs": [
    "<specific trade-off: what was chosen, what is gained, what is sacrificed>",
    "<another trade-off>",
    ...
  ],
  "improvements": [
    "<specific future improvement with implementation hint>",
    "<another improvement>",
    ...
  ]
}}

Requirements:
- At least 5 tradeoffs — each must name a specific design decision made above
- At least 5 improvements — each must be actionable with a technology or pattern name
- Be specific to {prompt}, not generic
- Tradeoffs format: "[Decision made] → [Benefit] vs [Cost/Risk]"
- Improvements format: "[What to add/change] using [Technology/Pattern] to [achieve goal]"

Output ONLY the JSON, nothing else.
"""

_MERMAID_PROMPT = """\
Generate a Mermaid.js flowchart for: {prompt}

Components: {components_summary}

Rules:
- Use `graph TD` (top-down)
- Node shapes: [Service] for microservices, ((DB)) for databases, {{Gateway}} for gateways/LBs, >Queue] for message queues
- Label edges with the data/action flowing between nodes
- Flow: Client → CDN/LB → API Gateway → Services → Databases/Queues
- Max 18 nodes total
- Use short node IDs (no spaces): CLIENT, CDN, GW, AUTH, etc.

Return ONLY the raw Mermaid code starting with "graph TD" — no fences, no explanation, just the diagram.
"""


class CriticAgent:
    name = "CriticAgent"

    def run(
        self,
        prompt: str,
        title: str,
        components: list,
        arch_overview: str,
        db_type: str,
        scaling_methods: list,
        mode: str = "standard",
    ) -> dict:
        """
        Returns:
            dict with keys: tradeoffs, improvements, mermaid_diagram
        """
        mode_hint = _MODE_HINTS.get(mode, _MODE_HINTS["standard"])

        components_summary = ", ".join(
            c.get("name", "") for c in components[:12]
        )
        scaling_summary = "; ".join(scaling_methods[:6]) if scaling_methods else "N/A"

        # --- Review ---
        review_raw = generate(
            _REVIEW_PROMPT.format(
                prompt=prompt,
                mode=mode,
                mode_hint=mode_hint,
                title=title,
                components_summary=components_summary,
                arch_overview=arch_overview[:800],
                db_type=db_type,
                scaling_methods=scaling_summary,
            ),
            max_tokens=1000,
        )
        review_data = _parse_json(review_raw, agent=self.name)

        # --- Mermaid diagram ---
        mermaid_raw = generate(
            _MERMAID_PROMPT.format(
                prompt=prompt,
                components_summary=components_summary,
            ),
            max_tokens=500,
        )
        mermaid_code = _clean_mermaid(mermaid_raw)

        return {
            "tradeoffs":       review_data.get("tradeoffs", []),
            "improvements":    review_data.get("improvements", []),
            "mermaid_diagram": mermaid_code,
        }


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


def _clean_mermaid(raw: str) -> str:
    """Strip markdown fences and ensure it starts with 'graph'."""
    lines = raw.strip().splitlines()
    cleaned = [l for l in lines if not l.strip().startswith("```")]
    result = "\n".join(cleaned).strip()
    if not result.startswith("graph"):
        for i, line in enumerate(result.splitlines()):
            if line.strip().startswith("graph"):
                result = "\n".join(result.splitlines()[i:])
                break
    return result
