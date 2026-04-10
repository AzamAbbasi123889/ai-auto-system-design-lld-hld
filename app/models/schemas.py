"""
app/models/schemas.py
---------------------
Pydantic request/response models.
DesignResponse mirrors the exact JSON structure stored in MongoDB.
"""

from __future__ import annotations
from typing import Literal, Optional, List
from pydantic import BaseModel, Field


# ──────────────────────────────────────────────
# Request
# ──────────────────────────────────────────────

class DesignRequest(BaseModel):
    prompt: str = Field(
        ...,
        min_length=3,
        max_length=500,
        description="The system to design, e.g. 'Design Netflix'",
        examples=["Design Netflix", "Design WhatsApp", "Design Amazon"],
    )
    mode: Literal["beginner", "standard", "advanced"] = Field(
        default="standard",
        description=(
            "'beginner' – plain English, "
            "'standard' – production-level detail, "
            "'advanced' – deep dive with CAP theorem, replication strategies"
        ),
    )

    model_config = {
        "json_schema_extra": {
            "examples": [
                {"prompt": "Design Netflix", "mode": "standard"},
                {"prompt": "Design Twitter", "mode": "advanced"},
                {"prompt": "Design a food delivery app", "mode": "beginner"},
            ]
        }
    }


# ──────────────────────────────────────────────
# Nested models (mirrors MongoDB document shape)
# ──────────────────────────────────────────────

class ArchitectureComponent(BaseModel):
    name: str
    description: str


class ArchitectureSection(BaseModel):
    overview: str
    components: List[ArchitectureComponent]


class TableOrCollection(BaseModel):
    name: str
    fields: List[str]


class DatabaseSection(BaseModel):
    type: str  # e.g. "NoSQL", "SQL", "Hybrid"
    tables_or_collections: List[TableOrCollection]


class ScalingSection(BaseModel):
    methods: List[str]


# ──────────────────────────────────────────────
# Main response (= exact MongoDB document shape)
# ──────────────────────────────────────────────

class DesignResponse(BaseModel):
    # Top-level identity
    title: str = Field(description="System name derived from the prompt")
    prompt: str = Field(description="Original user prompt")
    mode: str = Field(description="Design mode used")

    # Core design sections
    architecture: ArchitectureSection
    database: DatabaseSection
    scaling: ScalingSection
    tradeoffs: List[str] = Field(description="Trade-offs and limitations")
    improvements: List[str] = Field(description="Future improvement suggestions")

    # Extras
    mermaid_diagram: Optional[str] = Field(
        default=None,
        description="Mermaid.js flowchart of the architecture",
    )
    mongo_id: Optional[str] = Field(
        default=None,
        description="MongoDB document _id (set after persistence)",
    )
    metadata: dict = Field(
        default_factory=dict,
        description="Runtime metadata: model, latency, agents run",
    )
