---
title: ContractIQ API
emoji: ⚖️
colorFrom: indigo
colorTo: blue
sdk: gradio
app_file: app.py
pinned: false
---

# ContractIQ API

FastAPI backend for ContractIQ's contract review, semantic risk matching, saved-clause retrieval, and follow-up chat.

## Space configuration

This repository is the `backend/` directory deployed at the root of a Hugging Face Gradio Space. This Space runs ContractIQ as a Gradio Server, which is a FastAPI-compatible server. The app uses Gradio's native `app.launch()` lifecycle to serve the existing FastAPI routes on Hugging Face's public port. Routes such as `/api/v1/*`, `/health`, and `/docs` remain available. Do not add a separate Uvicorn startup command. No Dockerfile is required.

Set these values in **Space Settings → Variables and secrets**:

- `SECRET_KEY`: a long random value used to sign guest workspace tokens.
- `GROQ_API_KEY`: optional Groq API key for generated analysis and chat. The configured model is `openai/gpt-oss-120b`.
- `ENABLE_SEMANTIC_MODEL`: `true` to load `all-MiniLM-L6-v2` for semantic risk matching. This is enabled by default and should remain true for this deployment.
- `CORS_ORIGINS`: `https://contract-iq-xi.vercel.app` (plus any local development origin you need).
- `DATABASE_URL`: optional SQLAlchemy URL. Defaults to a local SQLite database.
- `UPLOAD_FOLDER`: optional upload path. Uploaded source documents are removed after analysis.

After the Space starts, check the Space home page, `/health`, and `/docs`. The Space launcher starts `app.py` once; no extra server process or port configuration is needed. The Vercel frontend forwards its `/api/*` requests to this Space.

## Local backend run

Install `requirements.txt`, set environment variables, then run:

```bash
uvicorn main:app --host 0.0.0.0 --port 7860
```

The sentence-transformer model is downloaded from Hugging Face on first startup and initialized on CPU. Startup can take a few minutes while Python dependencies and the model load. The Space's local SQLite database is ephemeral unless persistent storage is configured.

