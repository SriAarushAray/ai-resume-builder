# Resumiq — AI-Powered Resume Builder & Hybrid ATS Analyzer

**Live Demo:** https://ai-resume-builder-phi-gules.vercel.app  
**Frontend:** Vercel CDN | **Backends:** Dockerized Express & Flask Microservices on Render

**Resumiq** is a full-stack, 3-tier AI resume builder and ATS optimization platform built with **React 19**, **Node.js/Express**, **Python (Flask)**, **Firebase/Firestore**, and **Google Gemini**.

It combines an interactive drag-and-drop A4 resume workspace with a calibrated **Hybrid ATS Scoring Engine** (structured Job Description extraction + semantic vector embeddings + deterministic content & formatting heuristics) and multi-provider AI writing assistants.

---

## Key Features

### Interactive Resume Workspace
* **Drag-and-Drop Section Ordering:** Powered by `@dnd-kit/core` and `@dnd-kit/sortable` with customizable typography, line spacing, and section visibility.
* **Multiple ATS-Friendly Templates & Live A4 Preview:** Real-time paginated preview with one-click **PDF** (`jspdf` / `html2pdf.js`) and **DOCX** (`docx`) export.
* **External PDF Resume Parser:** Upload existing PDF resumes to automatically extract contact info, skills, experience, projects, and education into editable fields.
* **Cloud Sync & Multi-Provider Auth:** Firebase Authentication (Email/Password, Google) + OAuth profile import (GitHub & LinkedIn) with automatic Firestore reconciliation.

### Hybrid ATS Scoring Engine (`/ats-checker`)
* **Structured JD Extraction:** Uses `gemini-2.5-flash` JSON mode (with deterministic NLP fallback) to extract **Required (2×)**, **Preferred (1×)**, and **Soft Skills (0.5×)** from any industry job description.
* **Semantic Alignment:** Computes dense vector cosine similarity using `gemini-embedding-001` (with pure-Python TF-IDF fallback) blended with role-specific domain evidence.
* **Zero False-Positive Skill Matching:** Word-boundary token matching + normalized skill alias/implication graphs (prevents false matches like `R` → `React` or `Java` → `JavaScript`).
* **Calibrated 0–100 Rubric:** Combines Skills Match, Semantic Alignment, Content & Impact (real metric detection, strong vs. weak action verbs, pronoun/cliché hygiene), and ATS Formatting into one transparent breakdown.

### AI Career Suite
* **Prompt-to-Resume Generator:** Generate complete, ATS-structured drafts from a role prompt and experience level (Entry / Mid / Senior).
* **AI Bullet Rewriter & Summary Optimizer:** Rewrites bullets into quantified, action-verb-led statements without overwriting user data unexpectedly.
* **AI Skills Grouper & Suggester:** Categorizes raw skills into clean groups and recommends missing complementary technologies.
* **Job Description Matcher & Cover Letter Generator:** Tailors experience bullets to target JDs and drafts tone-adaptive cover letters (Professional, Enthusiastic, Creative, Formal).
* **Draftbot Chat Assistant:** Context-aware AI career coach with direct access to your active resume.

### Production Security & Performance Engineering
* **81% Smaller Initial JS Bundle:** Implemented route-level `React.lazy()` + `<Suspense>` code splitting in `src/App.jsx`, cutting the initial bundle from `1,613 kB` (`424 kB` gzip) down to `302 kB` (`91.5 kB` gzip).
* **API & Quota Protection:** Sliding-window per-IP rate limiting (`30 req/min` on AI/ATS routes, `20 req/min` on OAuth routes) and strict payload caps (`256 KB` Express / `512 KB` Flask) to prevent abuse.
* **Security Headers & OAuth Hardening:** Enforced `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` across Vercel, Nginx, Express, and Flask; locked OAuth `window.opener.postMessage` to the exact `FRONTEND_URL` origin.
* **Validated PDF Uploads & Fault Tolerance:** Client-side PDF upload validation (`.pdf` MIME/extension, 5 MB limit, `%PDF-` magic-byte check) plus a global React `ErrorBoundary` and `/api/health` + `/health` endpoints for cloud health checks.

---

## System Architecture

```mermaid
flowchart LR
    U[Browser / React 19 + Vite] -->|/api/*| E[Node.js + Express API :5000]
    U -->|/flask/*| P[Python Flask ATS & NLP :5001]
    U -->|Auth & Sync| F[(Firebase Auth & Firestore)]
    E -->|AI Generation & OAuth| G1[Gemini / Claude / OpenAI & GitHub/LinkedIn]
    P -->|JD Extraction & Embeddings| G2[Gemini 2.5 Flash + gemini-embedding-001]
    P -->|Skill Benchmarks| L[Lightcast / Local Taxonomy + SkillNER]
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, Tailwind CSS, React Router v7, `@dnd-kit`, `jspdf`, `html2pdf.js`, `docx` |
| **Node Backend** | Node.js, Express 5, Axios, CORS, dotenv |
| **Python ATS Service** | Python 3.11, Flask, Gunicorn, spaCy, SkillNER, TheFuzz, Google Generative AI |
| **Auth & Cloud Storage** | Firebase Authentication, Cloud Firestore |
| **DevOps & Deployment** | Docker, Docker Compose, Nginx, Vercel (Frontend), Render Blueprint (`render.yaml`) |

---

## Running Locally

### Option 1: Docker Compose (Recommended)
```bash
docker compose up --build
```
* Frontend (Nginx reverse proxy): `http://localhost:3000`
* Express API: `http://localhost:5000`
* Python ATS Microservice: `http://localhost:5001`

### Option 2: Local Development Servers
1. Install dependencies:
   ```bash
   npm install
   npm install --prefix server
   pip install -r python_server/requirements.txt
   python -m spacy download en_core_web_sm
   ```
2. Configure environment variables (`.env` in root and `server/.env`).
3. Start all 3 services concurrently:
   ```bash
   npm run dev
   ```

---

## Deploying Live (Vercel + Render — Free Tier)

1. **Deploy Backends on Render (Docker Blueprint):**
   * Push this repo to GitHub.
   * In [Render](https://render.com), click **New → Blueprint**, select this repo, and Render will automatically provision both `resumiq-express-api` and `resumiq-python-ats` from [render.yaml](./render.yaml).
   * Add your `GEMINI_API_KEY` (and optional OAuth/Lightcast keys) in the Render dashboard.
2. **Deploy Frontend on Vercel:**
   * Import this repo in [Vercel](https://vercel.com) (Framework Preset: **Vite**).
   * Add your `VITE_FIREBASE_*` environment variables in Vercel Project Settings.
   * If your Render service names differ from `resumiq-express-api` / `resumiq-python-ats`, update the URLs in [vercel.json](./vercel.json).
   * Set `FRONTEND_URL` on Render's Express service to your live `https://<your-app>.vercel.app` URL.

---

## Environment Variables

**Root `.env`** (Frontend + Python ATS Server):
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
GEMINI_API_KEY=...
# Optional:
LIGHTCAST_CLIENT_ID=...
LIGHTCAST_CLIENT_SECRET=...
```

**`server/.env`** (Express Backend):
```env
PORT=5000
FRONTEND_URL=http://localhost:5173
GEMINI_API_KEY=...
# Optional OAuth & alternate AI providers:
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
GITHUB_REDIRECT_URI=http://localhost:5000/api/auth/github/callback
LINKEDIN_CLIENT_ID=...
LINKEDIN_CLIENT_SECRET=...
LINKEDIN_REDIRECT_URI=http://localhost:5000/api/auth/linkedin/callback
```
