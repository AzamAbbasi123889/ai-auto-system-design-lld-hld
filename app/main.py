"""
app/main.py
-----------
FastAPI application — AI System Design Generator

Endpoints:
  POST   /design            → Run multi-agent pipeline, persist to MongoDB
  GET    /designs           → List all saved designs (query ?limit=N)
  GET    /designs/{id}      → Retrieve a specific design by MongoDB ID
  DELETE /designs/{id}      → Delete a design by MongoDB ID
  GET    /stats             → Aggregate stats (total count, by mode)
  GET    /health            → Health check (includes MongoDB ping)
  GET    /                  → Frontend UI (served from ./frontend/)
"""

import time
import logging
import os
import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Path, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.models.schemas import DesignRequest, DesignResponse
from app.agents import (
    PlannerAgent,
    ArchitectureAgent,
    DatabaseAgent,
    ScalingAgent,
    CriticAgent,
)
from app.utils.llm import LLM_PROVIDER, LOCAL_MODEL_NAME, GROQ_MODEL
from app.db import save_design, get_design_by_id, get_all_designs, delete_design, get_stats, ping_db, close_client

# ─────────────────────────────────────────────
# Logging
# ─────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s — %(message)s",
)
logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────
# Lifespan
# ─────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Warm up local model if needed
    if LLM_PROVIDER == "local":
        logger.info("Warming up local LLM model...")
        from app.utils.llm import _get_local_pipeline
        _get_local_pipeline()
        logger.info("Local model ready.")
    else:
        logger.info(f"LLM provider: Groq  model: {GROQ_MODEL}")

    # Test MongoDB connectivity
    connected = await ping_db()
    if connected:
        logger.info("✅ MongoDB connected successfully.")
    else:
        logger.warning("⚠️  MongoDB connection failed — designs will NOT be persisted.")

    yield
    await close_client()
    logger.info("Application shut down.")


# ─────────────────────────────────────────────
# App instance
# ─────────────────────────────────────────────
app = FastAPI(
    title="AI System Design Generator",
    description=(
        "Multi-agent AI pipeline that generates production-grade system designs "
        "and persists them to MongoDB. "
        "Pipeline: Planner → Architecture → Database → Scaling → Critic."
    ),
    version="2.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────
# Agent singletons
# ─────────────────────────────────────────────
planner_agent      = PlannerAgent()
architecture_agent = ArchitectureAgent()
database_agent     = DatabaseAgent()
scaling_agent      = ScalingAgent()
critic_agent       = CriticAgent()


# ─────────────────────────────────────────────
# Helper — safe deep-get
# ─────────────────────────────────────────────
def _get(d: dict, *keys, default=None):
    for k in keys:
        if not isinstance(d, dict):
            return default
        d = d.get(k, default)
        if d is None:
            return default
    return d


# ═══════════════════════════════════════════════════════════════════════════
# POST /design
# ═══════════════════════════════════════════════════════════════════════════
@app.post("/design", response_model=DesignResponse, tags=["Design"])
async def generate_design(request: DesignRequest):
    """
    Run the full 5-agent pipeline and persist the result to MongoDB.

    Returns a structured JSON document matching the MongoDB schema exactly.
    """
    start_time = time.time()
    prompt = request.prompt.strip()
    mode   = request.mode

    logger.info(f"▶ Design request | prompt='{prompt}' | mode='{mode}'")

    try:
        # ── Step 1: Planner ───────────────────────────────────────────────
        logger.info("  [1/5] PlannerAgent...")
        t0 = time.time()
        plan_data = planner_agent.run(prompt=prompt, mode=mode)
        logger.info(f"       done in {time.time()-t0:.1f}s")

        title      = plan_data.get("title", f"{prompt} — System Design")
        components = _get(plan_data, "architecture", "components", default=[])

        # ── Step 2: Architecture ──────────────────────────────────────────
        logger.info("  [2/5] ArchitectureAgent...")
        t0 = time.time()
        arch_data = architecture_agent.run(
            prompt=prompt, components=components, mode=mode
        )
        logger.info(f"       done in {time.time()-t0:.1f}s")

        arch_overview = _get(arch_data, "architecture", "overview", default="")

        # ── Step 3: Database ──────────────────────────────────────────────
        logger.info("  [3/5] DatabaseAgent...")
        t0 = time.time()
        db_data = database_agent.run(
            prompt=prompt, arch_overview=arch_overview, mode=mode
        )
        logger.info(f"       done in {time.time()-t0:.1f}s")

        db_type        = _get(db_data, "database", "type", default="Hybrid")
        db_collections = _get(db_data, "database", "tables_or_collections", default=[])

        # ── Step 4: Scaling ───────────────────────────────────────────────
        logger.info("  [4/5] ScalingAgent...")
        t0 = time.time()
        # Pass a compact DB summary as context
        db_summary = json.dumps({"type": db_type, "collections": [c.get("name") for c in db_collections]})
        scaling_data = scaling_agent.run(
            prompt=prompt, db_summary=db_summary, mode=mode
        )
        logger.info(f"       done in {time.time()-t0:.1f}s")

        scaling_methods = _get(scaling_data, "scaling", "methods", default=[])

        # ── Step 5: Critic ────────────────────────────────────────────────
        logger.info("  [5/5] CriticAgent...")
        t0 = time.time()
        critic_data = critic_agent.run(
            prompt=prompt,
            title=title,
            components=components,
            arch_overview=arch_overview,
            db_type=db_type,
            scaling_methods=scaling_methods,
            mode=mode,
        )
        logger.info(f"       done in {time.time()-t0:.1f}s")

        tradeoffs      = critic_data.get("tradeoffs", [])
        improvements   = critic_data.get("improvements", [])
        mermaid_diagram = critic_data.get("mermaid_diagram", None)

        # ── Assemble final document ───────────────────────────────────────
        total_time = round(time.time() - start_time, 2)
        metadata = {
            "llm_provider": LLM_PROVIDER,
            "model": LOCAL_MODEL_NAME if LLM_PROVIDER == "local" else GROQ_MODEL,
            "total_latency_seconds": total_time,
            "mode": mode,
            "agents_run": [
                "PlannerAgent", "ArchitectureAgent",
                "DatabaseAgent", "ScalingAgent", "CriticAgent",
            ],
        }

        mongo_doc = {
            "title":       title,
            "prompt":      prompt,
            "mode":        mode,
            "architecture": {
                "overview":   arch_overview,
                "components": components,
            },
            "database": {
                "type":                 db_type,
                "tables_or_collections": db_collections,
            },
            "scaling":      {"methods": scaling_methods},
            "tradeoffs":    tradeoffs,
            "improvements": improvements,
            "mermaid_diagram": mermaid_diagram,
            "metadata":     metadata,
        }

        # ── Persist to MongoDB ────────────────────────────────────────────
        mongo_id = None
        try:
            mongo_id = await save_design(mongo_doc)
            logger.info(f"✅ Saved to MongoDB: id={mongo_id}")
        except Exception as db_err:
            logger.warning(f"⚠️  MongoDB save failed (design still returned): {db_err}")

        logger.info(f"✅ Pipeline complete in {total_time}s")

        return DesignResponse(
            title=title,
            prompt=prompt,
            mode=mode,
            architecture={
                "overview":   arch_overview,
                "components": components,
            },
            database={
                "type":                 db_type,
                "tables_or_collections": db_collections,
            },
            scaling={"methods": scaling_methods},
            tradeoffs=tradeoffs,
            improvements=improvements,
            mermaid_diagram=mermaid_diagram,
            mongo_id=mongo_id,
            metadata=metadata,
        )

    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception(f"Pipeline error: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Pipeline failed: {str(e)}. Check server logs.",
        )


# ═══════════════════════════════════════════════════════════════════════════
# GET /designs  — list recent designs
# ═══════════════════════════════════════════════════════════════════════════
@app.get("/designs", tags=["History"])
async def list_designs(limit: int = Query(default=20, ge=1, le=100)):
    """Return the most recent N designs (lightweight list with title + prompt)."""
    try:
        designs = await get_all_designs(limit=limit)
        return {"count": len(designs), "designs": designs}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════════════════
# GET /designs/{id}  — retrieve single design
# ═══════════════════════════════════════════════════════════════════════════
@app.get("/designs/{design_id}", tags=["History"])
async def get_design(
    design_id: str = Path(..., description="MongoDB ObjectId of the design")
):
    """Retrieve the full JSON of a previously generated design by its MongoDB ID."""
    doc = await get_design_by_id(design_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Design '{design_id}' not found.")
    return doc


# ═══════════════════════════════════════════════════════════════════════════
# DELETE /designs/{id}  — delete a design
# ═══════════════════════════════════════════════════════════════════════════
@app.delete("/designs/{design_id}", tags=["History"])
async def remove_design(
    design_id: str = Path(..., description="MongoDB ObjectId of the design to delete")
):
    """Permanently delete a design from MongoDB by its ObjectId."""
    deleted = await delete_design(design_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Design '{design_id}' not found.")
    return {"deleted": True, "id": design_id}


# ═══════════════════════════════════════════════════════════════════════════
# GET /stats  — aggregate statistics
# ═══════════════════════════════════════════════════════════════════════════
@app.get("/stats", tags=["System"])
async def stats():
    """Return aggregate statistics about saved designs."""
    try:
        data = await get_stats()
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════════════════
# GET /health
# ═══════════════════════════════════════════════════════════════════════════
@app.get("/health", tags=["System"])
async def health_check():
    """Health check including MongoDB connectivity status."""
    mongo_ok = await ping_db()
    return {
        "status": "healthy",
        "llm_provider": LLM_PROVIDER,
        "model": LOCAL_MODEL_NAME if LLM_PROVIDER == "local" else GROQ_MODEL,
        "mongodb": "connected" if mongo_ok else "disconnected",
    }


# ═══════════════════════════════════════════════════════════════════════════
# Frontend
# ═══════════════════════════════════════════════════════════════════════════
_frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend")
if os.path.isdir(_frontend_path):
    app.mount("/static", StaticFiles(directory=_frontend_path), name="static")

    @app.get("/", include_in_schema=False)
    async def serve_frontend():
        return FileResponse(os.path.join(_frontend_path, "index.html"))
