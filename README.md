---
title: ContractIQ
emoji: ⚖️
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
short_description: Contract review with private clause search
---

# ContractIQ

**ContractIQ** is an AI-assisted contract review workspace for freelancers, founders, and small teams. It helps users compare an agreement with their priorities, understand potential risks, find related clauses in their own saved reviews, and prepare negotiation questions.

> ContractIQ provides preliminary decision support. It is not legal advice, a substitute for a qualified lawyer, or a database of verified court decisions.

**Live app:** [contract-iq-xi.vercel.app](https://contract-iq-xi.vercel.app) · **API and Docker Space:** [kshitij230-contract-iq-api.hf.space](https://kshitij230-contract-iq-api.hf.space) · **Source:** [github.com/kshitij730/ContractIQ](https://github.com/kshitij730/ContractIQ)

## Contents

- [Features](#features)
- [How a review works](#how-a-review-works)
- [Architecture and technology](#architecture-and-technology)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [Run with Docker](#run-with-docker)
- [Deploy on Hugging Face Spaces](#deploy-on-hugging-face-spaces)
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
- Ask follow-up questions about the current analysis and retrieve related clauses from the user's saved library.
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
| Deployment | Docker, Hugging Face Spaces | Reproducible local container and hosted Docker Space |

The frontend lives independently in `frontend/` as plain HTML, CSS, and JavaScript. FastAPI serves these files locally and in the Docker Space. There is no React, Next.js, Node.js, or frontend compilation step.

The review history is scoped to the private guest workspace. Select two saved reviews in the left history rail and choose **Compare selected reviews** to open Contract Change Radar. It compares risk categories and score snapshots stored with each analysis; it does not compare the source documents word for word.

## Project structure

```text
ContractIQ/
├── Dockerfile                       # Root image for Hugging Face Spaces and Compose
├── docker-compose.yml               # Local container and persistent SQLite volume
├── vercel.json                      # Static frontend output and Hugging Face API proxy
├── README.md                        # This guide and Hugging Face Space metadata
├── frontend/                        # Standalone static web application
│   ├── index.html                    # Single-page application markup
│   ├── styles.css                    # Responsive interface styles
│   └── app.js                        # Browser behavior and API calls
└── backend/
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

## Deploy the frontend on Vercel

The frontend is static HTML, CSS, and JavaScript in `frontend/`. The root `vercel.json` disables Next.js framework detection and build/install commands, then publishes that directory directly. It also rewrites `/static/*` asset requests to the files in the output directory and proxies `/api/*` requests to the Hugging Face backend. No React or Node build is required.

Connect this GitHub repository to Vercel with the repository root as the project root, then redeploy. The Vercel project should use the committed `vercel.json`; no custom build command or environment variable is needed. The browser calls `/api/v1`, and the Vercel rewrite forwards that request to the Hugging Face Space.

## Deploy on Hugging Face Spaces

The API is hosted at [kshitij230-contract-iq-api.hf.space](https://kshitij230-contract-iq-api.hf.space). The repository README contains Docker Space metadata, and the root Dockerfile builds `backend/` and `frontend/` into one container on port `7860`, the Hugging Face Docker Space default. The Space serves the same frontend directly when opened outside the Vercel app.

### Push this GitHub project to the existing Space

GitHub and Hugging Face Spaces are separate Git repositories. Pushing to GitHub does not update the Space automatically. Create a Hugging Face access token with **write** permission, then run these commands from the repository root. When Git asks for credentials, use your Hugging Face username and paste the access token as the password:

```powershell
git remote add huggingface https://huggingface.co/spaces/kshitij230/contract-iq-api
git push huggingface main
```

If the `huggingface` remote already exists, update its URL instead of adding it again:

```powershell
git remote set-url huggingface https://huggingface.co/spaces/kshitij230/contract-iq-api
git push huggingface main
```

The Space will rebuild from the root `Dockerfile`. Check the Space **Build logs** for errors, then verify `/health`, `/openapi.json`, and that `/api/v1/chat` appears among the API routes. Set `SECRET_KEY` and optionally `GROQ_API_KEY` in the Space's **Settings → Variables and secrets**. To retain saved reviews, attach persistent storage at `/data` and set `DATABASE_URL=sqlite:////data/contractiq.db` and `UPLOAD_FOLDER=/data/uploads`.

### New Space setup

1. Create a Hugging Face **Docker Space** or sync the repository to the existing Space repository.
2. Set the Space secret `SECRET_KEY` to a long, random value.
3. Optionally set `GROQ_API_KEY` as a Space secret.
4. To retain saved reviews, attach a Hugging Face Storage Bucket at `/data` and set these Space variables:

   ```text
   DATABASE_URL=sqlite:////data/contractiq.db
   UPLOAD_FOLDER=/data/uploads
   ```

The regular Space filesystem is temporary. Without a mounted Storage Bucket or external database, SQLite data can be lost when the Space restarts. See the [Hugging Face Docker Spaces guide](https://huggingface.co/docs/hub/en/spaces-sdks-docker) for port and storage details.

After changing the backend, push the GitHub commit to the Hugging Face remote using the instructions above, or rely on explicitly configured repository synchronization.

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
| `CORS_ORIGINS` | Comma-separated allowed browser origins. The UI is served same-origin by default. | `http://localhost:8000` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT lifetime in minutes. | `720` |
| `PORT` | Container port. Hugging Face Docker Spaces use `7860`. | `7860` in Docker |

## Data handling and limitations

- Uploaded files are temporary and deleted after analysis. Extracted contract text, analysis JSON, and clause chunks are stored for review history and search.
- When `GROQ_API_KEY` is configured, contract content and analysis context are sent to the Groq API for generated responses. Review the provider's terms before using confidential documents.
- Without a Groq key, the application uses local fallback responses. The semantic risk model may download weights on first start; OCR models may download when scans are processed.
- SQLite suits a small, single-instance demonstration. Hugging Face Spaces without mounted storage use an ephemeral filesystem. For higher concurrency or multiple service instances, use a managed database and shared object storage.
- Risk scores, dispute probabilities, financial estimates, generated legal analysis, and negotiation suggestions are not calibrated legal conclusions. Verify important findings with a qualified lawyer.
- New tables are initialized from SQLAlchemy models at startup. If a later release changes existing table columns, add and run a database migration.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `401 Unauthorized` | The browser automatically requests a fresh guest token. Check API availability if workspace startup continues to fail. |
| Clause search or follow-up reports `404` | Vercel forwards API calls to the Hugging Face Space. Sync or redeploy the Space from this repository so its API includes the current `/api/v1/search`, `/api/v1/chat`, and guest-session routes. Chat can give a limited answer from the open review while the chat endpoint is unavailable; saved-clause retrieval and full AI follow-ups require the updated Space. |
| Text extraction fails | Confirm the file is PDF, PNG, JPG/JPEG, or TXT and under 15 MB. Scans need legible text and OCR model availability. |
| Semantic matching is unavailable | Check that model dependencies installed successfully and the runtime can download model weights. Rule-based checks remain available. |
| LLM output uses fallback text | Set a valid `GROQ_API_KEY`; fallback responses are expected without it. |
| Saved reviews disappear after a Space restart | Attach persistent storage at `/data` and set the SQLite and upload paths shown above. |
| Docker Space does not start | Confirm the Space uses Docker SDK, exposes port `7860`, and has enough memory for its Python, OCR, and ML dependencies. |

## Author

Built by [Kshitij Sharma](https://github.com/kshitij730).


