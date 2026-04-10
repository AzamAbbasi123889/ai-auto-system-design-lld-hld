"""
run.py
------
Entry point for the AI System Design Generator.

Usage:
  python run.py
  OR: uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
"""

import os
import uvicorn
from dotenv import load_dotenv

load_dotenv()

HOST = os.getenv("APP_HOST", "0.0.0.0")
PORT = int(os.getenv("APP_PORT", "8000"))
DEBUG = os.getenv("DEBUG", "false").lower() == "true"

if __name__ == "__main__":
    print("=" * 60)
    print("  AI System Design Generator — FastAPI")
    print(f"  Running at http://localhost:{PORT}")
    print(f"  API Docs  at http://localhost:{PORT}/docs")
    print("=" * 60)
    uvicorn.run(
        "app.main:app",
        host=HOST,
        port=PORT,
        reload=DEBUG,
        log_level="info",
    )
