# ContractIQ

**ContractIQ** is an AI-assisted contract review workspace for freelancers, founders, and small teams. It helps users compare an agreement with their priorities, understand potential risks, find related clauses in their own saved reviews, and prepare negotiation questions.

> ContractIQ provides preliminary decision support. It is not legal advice, a substitute for a qualified lawyer, or a database of verified court decisions.

**Live app:** [contract-iq-xi.vercel.app](https://contract-iq-xi.vercel.app) · **API:** [Hugging Face Space](https://kshitij230-contract-iq-api.hf.space) · **Source:** [github.com/kshitij730/ContractIQ](https://github.com/kshitij730/ContractIQ)

## Contents

- [Features](#features)
- [How a review works](#how-a-review-works)
- [Architecture and technology](#architecture-and-technology)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [Run with Docker](#run-with-docker)
- [Deploy the backend on Hugging Face Spaces](#deploy-the-backend-on-hugging-face-spaces)
- [Database, search, and retrieval](#database-search-and-retrieval)
- [API reference](#api-reference)
- [Configuration](#configuration)
- [Data handling and limitations](#data-handling-and-limitations)
- [Troubleshooting](#troubleshooting)

## Features

### Contract review

- Upload PDF, scanned PDF, PNG, JPG/JPEG, or plain-text TXT files (maximum 15 MB).
- See the selected filename and a clear status while the file uploads and the review is processed; successful completion is confirmed in the page.
- Describe deal priorities such as payment timing, termination notice, or ownership of work.
- Extract text from documents. Text-based PDFs use `pypdf`; scanned documents use docTR OCR.
- Compare contract language with the user's expectations using deterministic checks and optional semantic similarity analysis.
- Return a score, risk findings, a plain-language explanation, negotiation draft, and outcome scenarios.

### Saved workspace

- Start immediately in an automatically created private guest workspace; no sign-up or login is required.
- Keep each browser's reviews separate. The browser stores a guest workspace ID and renews its access token automatically.
- Save each review, extracted text, structured analysis, and clause chunks in SQLite.
- Browse, reopen, and delete saved reviews in the current browser's workspace.
- Use the searchable review-history rail to return to a complete earlier analysis, including its saved deal priorities.
- Compare any two saved reviews with Contract Change Radar to see score movement and newly flagged, cleared, and continuing risk categories.
- Copy a focused negotiation email draft built from the distinct risk categories in the review.
- Search saved clauses by words or phrases and review related drafting suggestions.
- Ask multi-turn follow-up questions in a chat-style interface. Answers can use the uploaded contract's extracted text, flagged clauses, saved-library matches, and earlier turns in the conversation.
- Download a PDF report.

### Structured analysis

The API can also return legal verdicts, causal risk chains, a two-sided clause debate, saved-clause comparisons, and best/likely/worst outcome scenarios. The browser workspace puts review history beside a structured assessment, clause findings, a de-duplicated negotiation draft, saved-clause context, scenarios, chat, and report export.

## How a review works

```text
Upload + deal priorities
          │
          ▼
Text extraction (PDF / OCR / TXT)
          │
          ├── Deterministic risk rules
          ├── Optional semantic clause matching
          └── BM25 retrieval from the guest workspace's saved clauses
          │
          ▼
Structured analysis and recommendations
          │
          ├── Saved review and clause chunks (SQLite)
          ├── Browser results, follow-up chat, and PDF report
          └── Retrieved context for later searches and reviews
```

When `GROQ_API_KEY` is configured, ContractIQ uses Groq to generate explanations and structured analysis. Without a key, the app returns built-in fallback responses. Deterministic checks still run. Semantic risk matching loads the `all-MiniLM-L6-v2` sentence-transformer model when available.

## Architecture and technology

| Area | Technology | Role |
| --- | --- | --- |
| Browser UI | HTML, CSS, vanilla JavaScript | Upload, guest workspace, searchable history, review comparison, clause search, results, and chat |
| API | FastAPI, Uvicorn, Pydantic | Guest sessions, analysis, search, reports, and health check |
| Persistence | SQLAlchemy, SQLite | Guest workspaces, contract records, analysis JSON, and clause chunks |
| Retrieval | BM25 lexical ranking | Search and retrieve saved clauses for a guest workspace |
| Document extraction | pypdf, docTR | Text PDF extraction and OCR fallback for scans/images |
| Semantic risk matching | sentence-transformers, scikit-learn, PyTorch | Compare contract clauses with configured risk patterns |
| Optional language model | Groq API | Generate explanations, verdicts, debate, chat, and negotiation drafts |
| Deployment | Hugging Face Gradio Spaces, Vercel, Docker for local use | FastAPI backend on Hugging Face Spaces and static frontend on Vercel |

The frontend lives independently in `frontend/` as plain HTML, CSS, and JavaScript. FastAPI can serve these files in the combined local Docker setup; in production, Hugging Face Spaces runs the backend and Vercel serves the static frontend. There is no React, Next.js, Node.js, or frontend compilation step.

The review history is scoped to the private guest workspace. Select two saved reviews in the left history rail and choose **Compare selected reviews** to open Contract Change Radar. It compares risk categories and score snapshots stored with each analysis; it does not compare the source documents word for word.

## Project structure

```text
ContractIQ/
├── Dockerfile                       # Combined local image for API and frontend
├── docker-compose.yml               # Local container and persistent SQLite volume
├── vercel.json                      # Static frontend output and Hugging Face API proxy
├── README.md                        # Project guide and deployment instructions
├── frontend/                        # Standalone static web application
│   ├── index.html                    # Single-page application markup
│   ├── styles.css                    # Responsive interface styles
│   └── app.js                        # Browser behavior and API calls
└── backend/
    ├── app.py                       # Gradio Space entry point for FastAPI
    ├── README.md                    # Hugging Face Space metadata and setup notes
    ├── app/
    │   ├── api/endpoints/
    │   │   ├── analysis.py           # Analyze, chat, search, history, and reports
    │   │   └── auth.py               # Automatic guest workspace sessions
    │   ├── core/config.py            # Environment-based application settings
    │   ├── models/user.py             # User, contract, and clause-chunk tables
    │   ├── services/
    │   │   ├── retrieval.py           # Clause splitting, BM25 ranking, and search
    │   │   ├── ocr.py                 # PDF, image, and text extraction
    │   │   ├── logic.py               # Rule-based and semantic risk pipeline
    │   │   ├── ml_service.py          # Sentence-transformer risk matching
    │   │   ├── llm.py                 # Groq prompts and local fallbacks
    │   │   └── report_generator.py    # PDF report creation
    │   ├── main.py                   # FastAPI application and static page
    │   ├── requirements.txt          # Python dependencies
    │   └── .env.example              # Local configuration example
```

## Run locally

### Prerequisites

- Python 3.10 or later.
- PowerShell on Windows, or an equivalent shell on macOS/Linux.
- Optional: a Groq API key for language-model-generated content.
- OCR and semantic analysis dependencies may download model weights on first use.

### Install and start

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt

$env:SECRET_KEY = "replace-with-a-long-random-value"
$env:DATABASE_URL = "sqlite:///./contractiq.db"
$env:UPLOAD_FOLDER = "data/uploads"
$env:CORS_ORIGINS = "http://localhost:8000"
# Optional:
$env:GROQ_API_KEY = "your-groq-api-key"

python -m uvicorn main:app --reload --port 8000
```

Open [http://localhost:8000](http://localhost:8000). Interactive API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs).

No account setup is needed. The first visit creates a private guest workspace automatically. Reviews stay associated with that browser; clearing its site data removes the saved workspace ID and prevents returning to that workspace.

The SQLite database is created in the backend working directory by default. Uploaded source files are removed after analysis. Extracted text and analysis results remain in the database so saved reviews and clause search work.

## Run with Docker

The root Dockerfile builds the API and static frontend into one image. Docker Compose maps the service to port `8000` and persists SQLite data in a named volume mounted at `/data`.

```powershell
$env:SECRET_KEY = "replace-with-a-long-random-value"
# Optional:
$env:GROQ_API_KEY = "your-groq-api-key"

docker compose up --build
```

Open [http://localhost:8000](http://localhost:8000). Stop the container with `docker compose down`; the database volume is retained. `docker compose down -v` also removes the stored database and uploaded data.

## Deploy the backend on Hugging Face Spaces

The backend runs in a Hugging Face **Gradio SDK Space** without a Dockerfile. `backend/app.py` mounts a small Space status page onto the existing FastAPI service, so the API endpoints remain available alongside the Space UI. The semantic matcher loads `all-MiniLM-L6-v2` on CPU. When deploying, copy the contents of `backend/` to the root of the Space repository.

### Update the existing Space

1. Create a **Gradio Space** named `contract-iq-api` under the `kshitij230` account if it does not already exist. If you already have a Space for this API, use that repository instead. Available hardware and current limits are shown in the Space hardware selector.
2. Clone the Space repository:

   ```powershell
   git clone https://huggingface.co/spaces/kshitij230/contract-iq-api contract-iq-api-space
   ```

3. Copy the contents of this project's `backend/` directory into the cloned Space directory. Ensure the Space root contains `README.md`, `app.py`, `main.py`, `requirements.txt`, and `app/`. Keep the Space's `.git` directory. The Space README frontmatter must say `sdk: gradio` and `app_file: app.py`.
4. From the cloned Space directory, commit and push the backend files. This updates the Space SDK configuration and starts a Gradio build; no Docker SDK or Dockerfile is needed:

   ```powershell
   git add -A
   git commit -m "Deploy ContractIQ backend with semantic matching"
   git push
   ```

   If Git prompts for credentials, use your Hugging Face username and a Hugging Face access token with write permission as the password.
5. In the Space's **Settings → Variables and secrets**, set `SECRET_KEY` to a long random value, add `GROQ_API_KEY` for generated explanations/chat, and set `ENABLE_SEMANTIC_MODEL=true`. Set `CORS_ORIGINS=https://contract-iq-xi.vercel.app,http://localhost:8000` for API CORS and `GRADIO_TRUSTED_ORIGINS=https://contract-iq-xi.vercel.app` to let Gradio accept the Vercel frontend's API POSTs.
6. Wait for the Gradio build, then verify the Space home page, `/health`, and `/docs` on the Space URL.

Hugging Face reads `sdk: gradio` and `app_file: app.py` from the YAML block at the top of the Space root README. The Space root README is provided at `backend/README.md`; its `app.py` starts Uvicorn on the `PORT` supplied by Spaces and serves Gradio plus FastAPI from that process.

## Deploy the frontend on Vercel

The frontend is static HTML, CSS, and JavaScript in `frontend/`. The root `vercel.json` disables framework detection and build/install commands, publishes that directory directly, rewrites `/static/*` asset requests, and forwards `/api/*` to `https://kshitij230-contract-iq-api.hf.space`. No React or Node build is required.

Connect this GitHub repository to Vercel with the repository root as the project root, then deploy or redeploy. The committed `vercel.json` supplies the build settings and API rewrite; no environment variable is needed. The browser calls `/api/v1`, and Vercel forwards it to the Hugging Face Space.

### Database persistence

The default SQLite database stores guest workspaces and review history. The Space's regular filesystem is not persistent across restarts. For durable history, attach persistent storage to the Space at `/data`, then set `DATABASE_URL=sqlite:////data/contractiq.db` and `UPLOAD_FOLDER=/data/uploads` in its variables. Do not rely on the default container filesystem for durable user records.

## Database, search, and retrieval

### Stored records

SQLite stores:

- **Guest workspaces:** generated workspace identity and creation time. No email, password, or account setup is collected.
- **Contract records:** owner, uploaded filename, score, summary, extracted contract text, structured analysis (including the user's deal priorities), and creation time.
- **Clause chunks:** owner, contract, clause type, text, severity, and recommendation.

Each review and its chunks are scoped to the automatically created guest workspace. The browser stores a guest ID in local storage and uses it to reopen the same workspace on later visits. Deleting a review also removes its clause chunks. Clearing browser site data loses the guest ID; there is no account-based recovery or cross-device sync.

### BM25 retrieval

The retriever splits extracted text into clause-sized chunks, classifies common contract areas such as payment, termination, liability, intellectual property, confidentiality, and dispute resolution, then ranks matching chunks with BM25. Search results come from that user's saved reviews. During a new review or chat question, relevant saved clauses can be added to the language-model context.

This is lexical retrieval over SQLite, not a hosted vector database or a verified legal-precedent database. Its recommendations compare against the user's own saved clauses; they are not court outcomes or legal authority.

## API reference

Base URL locally: `http://localhost:8000`. The browser calls `POST /api/v1/auth/guest` automatically to obtain a workspace token. Other `/api/v1` routes require `Authorization: Bearer <access_token>`.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/auth/guest` | Create or reopen a guest workspace and return a token |
| `GET` | `/api/v1/auth/me` | Get the current guest workspace profile |
| `POST` | `/api/v1/analyze` | Upload and analyze a contract, then save it |
| `GET` | `/api/v1/history` | List the current user's saved reviews |
| `GET` | `/api/v1/history/{id}` | Load a saved analysis |
| `DELETE` | `/api/v1/history/{id}` | Delete a review and its clause chunks |
| `GET` | `/api/v1/search?q=...&limit=12` | Search the current user's saved clauses |
| `POST` | `/api/v1/chat` | Ask about an analysis and related saved clauses |
| `POST` | `/api/v1/download-report` | Create and download a PDF report |
| `GET` | `/health` | Deployment health check |

### Start a guest workspace

```bash
curl -X POST http://localhost:8000/api/v1/auth/guest \
  -H "Content-Type: application/json" \
  -d '{"guest_id":"f85d8ed0-766e-4eb0-a350-d5b4c0c1f43b"}'
```

Generate a UUID once per browser and keep it in local storage. Reuse that ID to reopen the same workspace. The response contains an `access_token`, a `guest_id`, and a workspace profile; send the token on protected routes.

### Analyze a contract

```bash
curl -X POST http://localhost:8000/api/v1/analyze \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -F "file=@service-agreement.pdf" \
  -F "user_explanation=I expect payment within 30 days and 30 days notice for termination."
```

The response contains an `analysis` object with a score, consolidated risk findings, the priorities entered for the review, explanations, recommendations, clause insights, and outcome scenarios. Repeated detections of the same issue are collapsed before scoring. The browser uses the consolidated findings to display one negotiation request per risk category. The response models are defined in `backend/app/schemas.py`.

### Search saved clauses

```bash
curl "http://localhost:8000/api/v1/search?q=late%20payment&limit=8" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Each result includes the source filename, matched clause text, risk level, recommendation, and BM25 relevance score.

## Configuration

Copy `backend/.env.example` to `backend/.env` when running from the `backend` directory, or set variables in the process environment.

| Variable | Description | Default |
| --- | --- | --- |
| `SECRET_KEY` | JWT signing key. Replace the development placeholder in shared deployments. | `change-me-before-production` |
| `DATABASE_URL` | SQLAlchemy connection URL. SQLite is configured by default. | `sqlite:///./contractiq.db` |
| `UPLOAD_FOLDER` | Temporary upload directory; source files are removed after processing. | `data/uploads` |
| `GROQ_API_KEY` | Optional key for generated analysis and chat. | Empty; fallback responses are used |
| `ENABLE_SEMANTIC_MODEL` | Load the optional sentence-transformer semantic matcher. | `true` |
| `CORS_ORIGINS` | Comma-separated allowed browser origins, including the Vercel frontend and local development origin. | `http://localhost:8000,https://contract-iq-xi.vercel.app` |
| `GRADIO_TRUSTED_ORIGINS` | Comma-separated trusted origins allowed to make requests through the Gradio Space proxy. | `https://contract-iq-xi.vercel.app` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT lifetime in minutes. | `720` |
| `PORT` | HTTP port supplied by the hosting platform. | `7860` on Hugging Face; `8000` locally |

## Data handling and limitations

- Uploaded files are temporary and deleted after analysis. Extracted contract text, analysis JSON, and clause chunks are stored for review history and search.
- When `GROQ_API_KEY` is configured, contract content and analysis context are sent to the Groq API for generated responses. Review the provider's terms before using confidential documents.
- Without a Groq key, the application uses local fallback responses. The semantic risk model downloads weights on first start; OCR models may download when scans are processed.
- SQLite suits a small, single-instance demonstration. Hugging Face Space container storage is not persistent by default. For durable history, configure persistent storage or an external managed database and shared object storage.
- Risk scores, dispute probabilities, financial estimates, generated legal analysis, and negotiation suggestions are not calibrated legal conclusions. Verify important findings with a qualified lawyer.
- New tables are initialized from SQLAlchemy models at startup. If a later release changes existing table columns, add and run a database migration.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `401 Unauthorized` | The browser automatically requests a fresh guest token. Check API availability if workspace startup continues to fail. |
| Clause search or follow-up reports `404` | Vercel forwards API calls to the Hugging Face Space. Confirm the Space contains the current backend files and includes `/api/v1/search`, `/api/v1/chat`, and guest-session routes. Chat can give a limited answer from the open review while the endpoint is unavailable; saved-clause retrieval and full AI follow-ups require the updated API. |
| Text extraction fails | Confirm the file is PDF, PNG, JPG/JPEG, or TXT and under 15 MB. Scans need legible text and OCR model availability. |
| Semantic matching is unavailable | Check that model dependencies installed successfully and the runtime can download model weights. Rule-based checks remain available. |
| LLM output uses fallback text | Set a valid `GROQ_API_KEY`; fallback responses are expected without it. |
| Saved reviews disappear after a Space restart | The default filesystem is not persistent. Attach persistent storage at `/data` or configure an external database, then set `DATABASE_URL` accordingly. |
| Hugging Face Space does not start | Confirm its root README has `sdk: gradio` and `app_file: app.py`, and that the Space root contains `app.py`, `main.py`, `requirements.txt`, and `app/`. Review the Gradio build logs for dependency or model download errors. |

## Author

Built by [Kshitij Sharma](https://github.com/kshitij730).


