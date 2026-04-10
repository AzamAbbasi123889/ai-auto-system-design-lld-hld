"""
app/db/mongo.py
---------------
Async MongoDB client using Motor.
Handles: connection, storing designs, retrieving designs, deleting, stats.

Collection schema (exact JSON stored):
{
  "_id": ObjectId (auto),
  "title": str,
  "prompt": str,
  "mode": str,
  "architecture": { "overview": str, "components": [...] },
  "database": { "type": str, "tables_or_collections": [...] },
  "scaling": { "methods": [...] },
  "tradeoffs": [...],
  "improvements": [...],
  "mermaid_diagram": str | None,
  "metadata": { "model": str, "total_latency_seconds": float, ... },
  "created_at": datetime
}
"""

import os
import logging
from datetime import datetime, timezone
from typing import Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

MONGODB_URI        = os.getenv("MONGODB_URI", "")
MONGODB_DB         = os.getenv("MONGODB_DB", "ai_system_design")
MONGODB_COLLECTION = os.getenv("MONGODB_COLLECTION", "designs")

# ---------------------------------------------------------------------------
# Client singleton — created once, reused across requests
# ---------------------------------------------------------------------------
_client: Optional[AsyncIOMotorClient] = None


def get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        if not MONGODB_URI:
            raise RuntimeError("MONGODB_URI is not set in .env")
        _client = AsyncIOMotorClient(MONGODB_URI)
        logger.info("MongoDB client created.")
    return _client


def get_collection():
    return get_client()[MONGODB_DB][MONGODB_COLLECTION]


# ---------------------------------------------------------------------------
# Operations
# ---------------------------------------------------------------------------

async def save_design(design_doc: dict) -> str:
    """
    Insert a design document into MongoDB.
    Adds `created_at` timestamp automatically.
    Returns the inserted document's string ID.
    """
    collection = get_collection()
    design_doc["created_at"] = datetime.now(timezone.utc)
    result = await collection.insert_one(design_doc)
    inserted_id = str(result.inserted_id)
    logger.info(f"Design saved to MongoDB with id={inserted_id}")
    return inserted_id


async def get_design_by_id(design_id: str) -> Optional[dict]:
    """Retrieve a single design by its MongoDB ObjectId string."""
    collection = get_collection()
    try:
        doc = await collection.find_one({"_id": ObjectId(design_id)})
        if doc:
            doc["_id"] = str(doc["_id"])
            if "created_at" in doc and isinstance(doc["created_at"], datetime):
                doc["created_at"] = doc["created_at"].isoformat()
        return doc
    except Exception as e:
        logger.warning(f"get_design_by_id failed: {e}")
        return None


async def get_all_designs(limit: int = 50) -> list[dict]:
    """Return the most recent designs (newest first)."""
    collection = get_collection()
    cursor = (
        collection
        .find({}, {"_id": 1, "title": 1, "prompt": 1, "mode": 1, "created_at": 1})
        .sort("created_at", -1)
        .limit(limit)
    )
    results = []
    async for doc in cursor:
        doc["_id"] = str(doc["_id"])
        if "created_at" in doc and isinstance(doc["created_at"], datetime):
            doc["created_at"] = doc["created_at"].isoformat()
        results.append(doc)
    return results


async def delete_design(design_id: str) -> bool:
    """Delete a design by its MongoDB ObjectId. Returns True if deleted."""
    collection = get_collection()
    try:
        result = await collection.delete_one({"_id": ObjectId(design_id)})
        deleted = result.deleted_count > 0
        if deleted:
            logger.info(f"Design {design_id} deleted from MongoDB.")
        return deleted
    except Exception as e:
        logger.warning(f"delete_design failed: {e}")
        return False


async def get_stats() -> dict:
    """Return aggregate stats about saved designs."""
    collection = get_collection()
    try:
        total = await collection.count_documents({})
        pipeline = [
            {"$group": {"_id": "$mode", "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]
        mode_counts = {}
        async for doc in collection.aggregate(pipeline):
            mode_counts[doc["_id"]] = doc["count"]

        latest_cursor = collection.find(
            {}, {"title": 1, "created_at": 1}
        ).sort("created_at", -1).limit(1)
        latest = None
        async for doc in latest_cursor:
            latest = {
                "title": doc.get("title", ""),
                "created_at": doc["created_at"].isoformat() if isinstance(doc.get("created_at"), datetime) else None,
            }

        return {
            "total_designs": total,
            "by_mode": mode_counts,
            "latest": latest,
        }
    except Exception as e:
        logger.warning(f"get_stats failed: {e}")
        return {"total_designs": 0, "by_mode": {}, "latest": None}


async def ping_db() -> bool:
    """Test MongoDB connectivity. Returns True if connected."""
    try:
        await get_client().admin.command("ping")
        return True
    except Exception as e:
        logger.error(f"MongoDB ping failed: {e}")
        return False


async def close_client():
    """Close the MongoDB connection gracefully."""
    global _client
    if _client:
        _client.close()
        _client = None
        logger.info("MongoDB client closed.")
