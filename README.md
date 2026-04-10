# 🏗️ AI System Design Generator

A production-ready **multi-agent AI backend** built with **FastAPI** that generates complete, FAANG-level system designs from a single prompt.

---

## ✨ Features

| Feature | Detail |
|---|---|
| 🧠 **Multi-Agent Pipeline** | 5 specialized agents run sequentially |
| 🤖 **Dual LLM Support** | Groq API (recommended) or local flan-t5 |
| 📊 **Mermaid Diagrams** | Auto-generated architecture flowcharts |
| 🌱 / ⚙️ / 🚀 **3 Design Modes** | Beginner, Standard, Advanced |
| 💻 **Premium Frontend** | Dark-mode UI with live pipeline progress |
| 📖 **Auto API Docs** | Swagger UI at `/docs` |

---

## 🤖 Agent Pipeline

```
POST /design
     │
     ▼
🧠 PlannerAgent        → Decomposes prompt into system components
     │
     ▼
🏗️ ArchitectureAgent   → Services, APIs, request flows, tech stack
     │
     ▼
🗄️ DatabaseAgent       → SQL/NoSQL schemas per service + indexing
     │
     ▼
📈 ScalingAgent        → Caching, CDN, sharding, HA, auto-scaling
     │
     ▼
🔍 CriticAgent         → Score, trade-offs, gaps, Mermaid diagram
```

---

## 🚀 Quick Start

### 1. Clone & enter project
```bash
cd "ai system design auto"
```

### 2. Create virtual environment
```bash
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS/Linux
```

### 3. Install dependencies
```bash
pip install -r requirements.txt
```

### 4. Configure environment
```bash
copy .env.example .env
# Edit .env and add your GROQ_API_KEY
```

Get a free Groq API key at: https://console.groq.com

### 5. Run the server
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 6. Open in browser
- **Frontend UI**: http://localhost:8000
- **Swagger API Docs**: http://localhost:8000/docs

---

## 📡 API Reference

### `POST /design`

```json
{
  "prompt": "Design Netflix",
  "mode": "standard"
}
```

**Mode options:**
- `"beginner"` — Plain English, analogies, simplified
- `"standard"` — Production-level detail (default)
- `"advanced"` — Deep dive: CAP theorem, consistency models, FAANG-level

**Response:**
```json
{
  "prompt": "Design Netflix",
  "mode": "standard",
  "plan": "...",
  "architecture": "...",
  "database": "...",
  "scaling": "...",
  "review": "...",
  "mermaid_diagram": "graph TD\n  ...",
  "metadata": {
    "llm_provider": "groq",
    "model": "llama3-70b-8192",
    "total_latency_seconds": 18.4,
    "agents_run": ["PlannerAgent", "ArchitectureAgent", "DatabaseAgent", "ScalingAgent", "CriticAgent"]
  }
}
```

### `GET /health`
```json
{ "status": "healthy", "llm_provider": "groq", "model": "llama3-70b-8192" }
```

---

## 🔧 Configuration

| Variable | Default | Description |
|---|---|---|
| `LLM_PROVIDER` | `groq` | `groq` or `local` |
| `GROQ_API_KEY` | — | Required if using Groq |
| `GROQ_MODEL` | `llama3-70b-8192` | Any Groq model |
| `LOCAL_MODEL_NAME` | `google/flan-t5-base` | HF model ID |
| `LOCAL_MAX_NEW_TOKENS` | `512` | Token limit for local model |

---

## 📁 Project Structure

```
ai system design auto/
├── app/
├── main.py                 # FastAPI app + /design endpoint
│   ├── agents/
│   │   ├── planner.py          # Component decomposition
│   │   ├── architecture.py     # Service + API design
│   │   ├── database.py         # Schema generation
│   │   ├── scaling.py          # Scaling + HA strategy
│   │   └── critic.py           # Review + Mermaid diagram
│   ├── utils/
│   │   └── llm.py              # Groq + local LLM interface
│   └── models/
│       └── schemas.py          # Pydantic request/response models
├── frontend/
│   ├── index.html              # Premium dark-mode UI
│   ├── style.css               # Design system
│   └── app.js                  # Frontend logic
├── requirements.txt
├── .env.example
└── README.md
```

---

## 🧪 Testing the API

```bash
curl -X POST http://localhost:8000/design \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Design Netflix", "mode": "standard"}'
```

---

## 🔮 Extending the System

**Add a new agent:**
1. Create `app/agents/my_agent.py`
2. Add to `app/agents/__init__.py`
3. Wire into the pipeline in `app/main.py`

**Add MongoDB later:**
- Add `motor` to requirements.txt
- Create `app/db/` module
- Store design results in `POST /design` handler
