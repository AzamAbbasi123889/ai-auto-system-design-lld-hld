"""
app/agents/scaling.py
---------------------
ScalingAgent — Returns scaling strategy and methods as strict JSON.

Output:
{
  "scaling": {
    "methods": [
      "Horizontal auto-scaling of stateless microservices using Kubernetes HPA",
      "Redis Cluster for distributed caching with 99% hit rate target",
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
    "beginner":  "Explain each scaling technique in plain English with a simple analogy.",
    "standard":  "Concrete strategies with specific technologies and realistic metrics.",
    "advanced":  "Deep: auto-scaling policies, multi-region replication, sharding strategy, cache invalidation, rate limiting algorithms, chaos engineering.",
}

_PROMPT = """\
You are a senior site reliability engineer and distributed systems expert.

System: {prompt}
Mode: {mode} — {mode_hint}

Database design:
{db_summary}

Design a complete scaling strategy for {prompt}.

Return ONLY a valid JSON object — no explanation, no markdown, no code fences.

JSON structure:
{{
  "scaling": {{
    "methods": [
      "<specific, actionable scaling method with technology name and metric where applicable>",
      "<another method>",
      ...
    ]
  }}
}}

Requirements — methods list MUST include at least one item for each category:
1. Load Balancing (e.g. "Nginx/HAProxy Layer-7 load balancing with least-connections algorithm")
2. Caching (e.g. "Redis Cluster with write-through caching, 15-min TTL for user sessions")
3. CDN (e.g. "CloudFront CDN serving static assets and video segments globally")
4. Database scaling (e.g. "Cassandra horizontal sharding by user_id with consistent hashing")
5. Horizontal scaling (e.g. "Kubernetes HPA scaling API pods from 10 to 500 based on RPS")
6. Message queues (e.g. "Apache Kafka with 100 partitions for video upload events")
7. Rate limiting (e.g. "Token bucket algorithm: 1000 req/min per API key via Redis")
8. Geographic distribution (e.g. "Multi-region active-active deployment across 3 AWS regions")

Provide 10-15 methods total. Be specific to {prompt}.

Output ONLY the JSON, nothing else.
"""


class ScalingAgent:
    name = "ScalingAgent"

    def run(self, prompt: str, db_summary: str, mode: str = "standard") -> dict:
        """
        Args:
            prompt:     Original user input
            db_summary: Database section string for context
            mode:       "beginner" | "standard" | "advanced"

        Returns:
            dict with key: scaling
        """
        llm_prompt = _PROMPT.format(
            prompt=prompt,
            mode=mode,
            mode_hint=_MODE_HINTS.get(mode, _MODE_HINTS["standard"]),
            db_summary=db_summary[:800],
        )
        raw = generate(llm_prompt, max_tokens=900)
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
