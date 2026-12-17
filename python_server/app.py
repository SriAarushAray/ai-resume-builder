# -*- coding: utf-8 -*-
import sys
import os
import re
import json
import math
import time
from collections import Counter, defaultdict

# Force UTF-8 output so Windows console doesn't crash on any Unicode in print()
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except AttributeError:
        pass  # Python < 3.7

from flask import Flask, request, jsonify
from flask_cors import CORS
import requests
from dotenv import load_dotenv
from thefuzz import fuzz

# Optional spaCy + SkillNER (gracefully falls back to regex + Gemini if unavailable)
try:
    import spacy
    from spacy.matcher import PhraseMatcher
    from skillNer.general_params import SKILL_DB
    from skillNer.skill_extractor_class import SkillExtractor
    _HAS_SPACY = True
except Exception as _spacy_import_err:
    print(f"Flask: spaCy/SkillNER unavailable ({_spacy_import_err}) - using regex + Gemini hybrid extractor.")
    spacy = None
    PhraseMatcher = None
    SKILL_DB = {}
    SkillExtractor = None
    _HAS_SPACY = False

try:
    import google.generativeai as genai
except Exception as _genai_err:
    print(f"Flask: google.generativeai unavailable ({_genai_err})")
    genai = None

# -- Load environment variables from ROOT .env (not python_server/.env) -------
_ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_ENV_PATH = os.path.join(_ROOT_DIR, ".env")
load_dotenv(dotenv_path=_ENV_PATH)

# Configure Gemini AI
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY and genai:
    genai.configure(api_key=GEMINI_API_KEY)
else:
    print("WARNING: GEMINI_API_KEY not found in root .env file")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 512 * 1024  # 512 KB max JSON payload

_FRONTEND_ORIGINS = [
    o.strip() for o in os.getenv("FRONTEND_URL", "http://localhost:5173,http://localhost:3000").split(",") if o.strip()
]
CORS(app, origins=_FRONTEND_ORIGINS if os.getenv("FLASK_ENV") == "production" else "*")

# Per-IP sliding-window rate limiter (30 req/min on AI & ATS endpoints)
_RATE_BUCKETS = defaultdict(list)
_RATE_WINDOW_SEC = 60
_RATE_MAX_REQ = 30


@app.before_request
def _enforce_rate_limit():
    if request.path.startswith("/api/"):
        ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "unknown").split(",")[0].strip()
        now = time.time()
        bucket = [t for t in _RATE_BUCKETS[ip] if now - t < _RATE_WINDOW_SEC]
        if len(bucket) >= _RATE_MAX_REQ:
            _RATE_BUCKETS[ip] = bucket
            return jsonify({"error": "Rate limit exceeded (30 requests/minute). Please wait a moment."}), 429
        bucket.append(now)
        _RATE_BUCKETS[ip] = bucket


@app.after_request
def _add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.errorhandler(413)
def _handle_payload_too_large(_err):
    return jsonify({"error": "Request payload too large (max 512KB)."}), 413

# -- Load spaCy model & SkillExtractor ----------------------------------------
nlp = None
skill_extractor = None
if _HAS_SPACY:
    try:
        nlp = spacy.load("en_core_web_sm")
        print("Flask: spaCy en_core_web_sm loaded successfully.")
    except Exception as e:
        print(f"Flask: spaCy model load failed: {e}")

    if nlp is not None:
        try:
            skill_extractor = SkillExtractor(nlp, SKILL_DB, PhraseMatcher)
            print("Flask: SkillExtractor initialized successfully.")
        except Exception as e:
            print(f"Flask: SkillExtractor initialization failed: {e}")
            skill_extractor = None


# =============================================================================
# FIX 1 - ROLE MAP: resolve typed job title -> benchmark profile key
# =============================================================================
ROLE_MAP = {
    # Frontend
    "frontend":             "Web Developers (Frontend Engineer)",
    "front end":            "Web Developers (Frontend Engineer)",
    "front-end":            "Web Developers (Frontend Engineer)",
    "react developer":      "Web Developers (Frontend Engineer)",
    "ui developer":         "Web Developers (Frontend Engineer)",
    "web developer":        "Web Developers (Frontend Engineer)",
    "javascript developer": "Web Developers (Frontend Engineer)",
    "vue developer":        "Web Developers (Frontend Engineer)",
    "angular developer":    "Web Developers (Frontend Engineer)",
    # Backend
    "backend":              "Software Quality Assurance Analysts (Backend Engineer)",
    "back end":             "Software Quality Assurance Analysts (Backend Engineer)",
    "back-end":             "Software Quality Assurance Analysts (Backend Engineer)",
    "node developer":       "Software Quality Assurance Analysts (Backend Engineer)",
    "python developer":     "Software Quality Assurance Analysts (Backend Engineer)",
    "api developer":        "Software Quality Assurance Analysts (Backend Engineer)",
    "server-side":          "Software Quality Assurance Analysts (Backend Engineer)",
    # Full stack
    "fullstack":            "Software Developers",
    "full stack":           "Software Developers",
    "full-stack":           "Software Developers",
    "mern":                 "Software Developers",
    "mean":                 "Software Developers",
    # Software / General
    "software engineer":    "Software Developers",
    "software developer":   "Software Developers",
    "swe":                  "Software Developers",
    "sde":                  "Software Developers",
    # Data / ML
    "data scientist":       "Data Scientists",
    "data analyst":         "Data Scientists",
    "research scientist":   "Data Scientists",
    "machine learning":     "Machine Learning Engineer",
    "ml engineer":          "Machine Learning Engineer",
    "ai engineer":          "Machine Learning Engineer",
    "deep learning":        "Machine Learning Engineer",
    "data engineer":        "Machine Learning Engineer",
    # DevOps / Cloud
    "devops":               "Computer Network Architects (DevOps / Cloud)",
    "cloud engineer":       "Computer Network Architects (DevOps / Cloud)",
    "platform engineer":    "Computer Network Architects (DevOps / Cloud)",
    "site reliability":     "Computer Network Architects (DevOps / Cloud)",
    "sre":                  "Computer Network Architects (DevOps / Cloud)",
    "infrastructure":       "Computer Network Architects (DevOps / Cloud)",
    # Product / Project
    "product manager":      "IT Project Managers (Product Manager)",
    "project manager":      "IT Project Managers (Product Manager)",
    "scrum master":         "IT Project Managers (Product Manager)",
    "program manager":      "IT Project Managers (Product Manager)",
    "product owner":        "IT Project Managers (Product Manager)",
    # Design
    "ui/ux":                "Graphic Designers (UI/UX Designer)",
    "ux designer":          "Graphic Designers (UI/UX Designer)",
    "ui designer":          "Graphic Designers (UI/UX Designer)",
    "product designer":     "Graphic Designers (UI/UX Designer)",
    "graphic designer":     "Graphic Designers (UI/UX Designer)",
    # Systems / Business
    "systems analyst":      "Computer Systems Analysts",
    "business analyst":     "Computer Systems Analysts",
    "solution architect":   "Computer Systems Analysts",
    "technical analyst":    "Computer Systems Analysts",
}


def resolve_role(target_job_title: str) -> str:
    """
    FIX 1: Map user-typed job title directly to a benchmark profile.
    No resume-text reading - uses exactly what the user typed.
    """
    title_lower = target_job_title.lower().strip()
    for keyword, role in ROLE_MAP.items():
        if keyword in title_lower:
            print(f"Flask: Resolved role '{target_job_title}' -> '{role}'")
            return role
    # Fallback - return as-is so EMSI live API can try it
    print(f"Flask: No role map match for '{target_job_title}' - using as-is")
    return target_job_title.strip()


# =============================================================================
# LOCAL EMSI LIGHTCAST FALLBACK DATABASE
# =============================================================================
LOCAL_LIGHTCAST_FALLBACK = {
    "Software Developers": {
        "title": "Software Developers",
        "skills": [
            {"name": "Software Engineering", "postings": 12000},
            {"name": "Software Development Life Cycle", "postings": 10000},
            {"name": "Git", "postings": 9000},
            {"name": "Algorithms", "postings": 8000},
            {"name": "Data Structures", "postings": 8000},
            {"name": "System Design", "postings": 7000},
            {"name": "SQL", "postings": 7500},
            {"name": "Code Review", "postings": 6000},
            {"name": "Agile Methodology", "postings": 5500},
            {"name": "Docker", "postings": 5000}
        ],
        "keywords": ["software developer", "software engineer", "full stack", "fullstack", "developer", "engineer", "sde"]
    },
    "Web Developers (Frontend Engineer)": {
        "title": "Web Developers (Frontend Engineer)",
        "skills": [
            {"name": "React", "postings": 15000},
            {"name": "JavaScript", "postings": 14000},
            {"name": "TypeScript", "postings": 12000},
            {"name": "CSS", "postings": 10000},
            {"name": "HTML", "postings": 9500},
            {"name": "Frontend Development", "postings": 9000},
            {"name": "Next.js", "postings": 8000},
            {"name": "Tailwind CSS", "postings": 7500},
            {"name": "Redux", "postings": 6000},
            {"name": "Webpack", "postings": 5000}
        ],
        "keywords": ["frontend", "front-end", "react developer", "ui developer", "javascript developer", "web developer"]
    },
    "Software Quality Assurance Analysts (Backend Engineer)": {
        "title": "Software Quality Assurance Analysts (Backend Engineer)",
        "skills": [
            {"name": "Node.js", "postings": 12000},
            {"name": "Python", "postings": 11000},
            {"name": "REST APIs", "postings": 10500},
            {"name": "Databases", "postings": 10000},
            {"name": "PostgreSQL", "postings": 9000},
            {"name": "Express.js", "postings": 8500},
            {"name": "Microservices", "postings": 8000},
            {"name": "MongoDB", "postings": 7500},
            {"name": "Docker", "postings": 7000},
            {"name": "Redis", "postings": 6000}
        ],
        "keywords": ["backend", "back-end", "database", "node developer", "api developer", "server-side"]
    },
    "Computer Network Architects (DevOps / Cloud)": {
        "title": "Computer Network Architects (DevOps / Cloud)",
        "skills": [
            {"name": "Amazon Web Services", "postings": 13000},
            {"name": "Docker", "postings": 11500},
            {"name": "Kubernetes", "postings": 11000},
            {"name": "CI/CD Pipelines", "postings": 10500},
            {"name": "Terraform", "postings": 10000},
            {"name": "Linux", "postings": 9500},
            {"name": "Cloud Computing", "postings": 9000},
            {"name": "Bash", "postings": 8000},
            {"name": "Ansible", "postings": 7000},
            {"name": "Jenkins", "postings": 6500}
        ],
        "keywords": ["devops", "cloud", "infrastructure", "network architect", "sre", "site reliability", "sysadmin", "platform engineer"]
    },
    "Data Scientists": {
        "title": "Data Scientists",
        "skills": [
            {"name": "Python", "postings": 14000},
            {"name": "Data Analysis", "postings": 13000},
            {"name": "SQL", "postings": 11000},
            {"name": "Statistics", "postings": 10000},
            {"name": "Pandas", "postings": 9500},
            {"name": "NumPy", "postings": 9000},
            {"name": "Machine Learning", "postings": 8500},
            {"name": "Scikit-Learn", "postings": 8000},
            {"name": "Data Visualization", "postings": 7500},
            {"name": "R", "postings": 6000}
        ],
        "keywords": ["data scientist", "data analyst", "research scientist"]
    },
    "Machine Learning Engineer": {
        "title": "Machine Learning Engineer",
        "skills": [
            {"name": "Machine Learning", "postings": 15000},
            {"name": "Python", "postings": 14000},
            {"name": "PyTorch", "postings": 12000},
            {"name": "Deep Learning", "postings": 11000},
            {"name": "TensorFlow", "postings": 10000},
            {"name": "Natural Language Processing", "postings": 9500},
            {"name": "Computer Vision", "postings": 9000},
            {"name": "MLOps", "postings": 8500},
            {"name": "Transformers", "postings": 8000},
            {"name": "Model Fine-Tuning", "postings": 7500}
        ],
        "keywords": ["machine learning engineer", "ml engineer", "ai engineer", "deep learning engineer"]
    },
    "IT Project Managers (Product Manager)": {
        "title": "IT Project Managers (Product Manager)",
        "skills": [
            {"name": "Product Strategy", "postings": 12000},
            {"name": "Agile Sprints", "postings": 10000},
            {"name": "Project Management", "postings": 9500},
            {"name": "Roadmapping", "postings": 9000},
            {"name": "Product Owner", "postings": 8500},
            {"name": "Jira", "postings": 8000},
            {"name": "Scrum Master", "postings": 7500},
            {"name": "Cross-Functional Collaboration", "postings": 7000},
            {"name": "User Research", "postings": 6500},
            {"name": "A/B Testing", "postings": 6000}
        ],
        "keywords": ["product manager", "project manager", "scrum master", "program manager", "product owner", "pm"]
    },
    "Graphic Designers (UI/UX Designer)": {
        "title": "Graphic Designers (UI/UX Designer)",
        "skills": [
            {"name": "Figma", "postings": 13000},
            {"name": "User Experience Design", "postings": 12000},
            {"name": "User Interface Design", "postings": 11000},
            {"name": "Wireframing", "postings": 10000},
            {"name": "Prototyping", "postings": 9000},
            {"name": "Graphic Design", "postings": 8500},
            {"name": "Adobe Creative Suite", "postings": 8000},
            {"name": "User Research", "postings": 7500},
            {"name": "Interaction Design", "postings": 7000},
            {"name": "Usability Testing", "postings": 6500}
        ],
        "keywords": ["designer", "ui/ux", "ux designer", "ui designer", "graphic designer", "product designer"]
    },
    "Computer Systems Analysts": {
        "title": "Computer Systems Analysts",
        "skills": [
            {"name": "Systems Analysis", "postings": 12000},
            {"name": "System Design", "postings": 11000},
            {"name": "Requirements Gathering", "postings": 10000},
            {"name": "Business Analysis", "postings": 9500},
            {"name": "SQL", "postings": 9000},
            {"name": "IT Project Management", "postings": 8500},
            {"name": "Data Analysis", "postings": 8000},
            {"name": "Solution Architecture", "postings": 7500},
            {"name": "Technical Writing", "postings": 7000},
            {"name": "Agile Methodology", "postings": 6000}
        ],
        "keywords": ["systems analyst", "business analyst", "it analyst", "solution architect", "technical analyst"]
    }
}


# =============================================================================
# FIX 3 - SKILL ALIAS MAP + FUZZY MATCHING
# =============================================================================
SKILL_ALIASES = {
    # JavaScript ecosystem
    "reactjs":              "react",
    "react.js":             "react",
    "react js":             "react",
    "vuejs":                "vue",
    "vue.js":               "vue",
    "angularjs":            "angular",
    "angular.js":           "angular",
    "nodejs":               "node.js",
    "node js":              "node.js",
    "node":                 "node.js",
    "nextjs":               "next.js",
    "next js":              "next.js",
    "expressjs":            "express",
    "express.js":           "express",
    "ts":                   "typescript",
    "js":                   "javascript",
    "tailwind":             "tailwind css",
    "tailwindcss":          "tailwind css",
    # Python
    "py":                   "python",
    "sklearn":              "scikit-learn",
    "scikit learn":         "scikit-learn",
    # Databases
    "postgres":             "postgresql",
    "mongo":                "mongodb",
    "mongo db":             "mongodb",
    "mssql":                "sql server",
    "dynamo":               "dynamodb",
    # Cloud
    "amazon web services":  "aws",
    "google cloud":         "gcp",
    "google cloud platform": "gcp",
    # DevOps
    "k8s":                  "kubernetes",
    "cicd":                 "ci/cd",
    "ci cd":                "ci/cd",
    "github actions":       "ci/cd",
    "jenkins":              "ci/cd",
    # ML / AI - direct aliases
    "nlp":                          "natural language processing",
    "natural lang processing":      "natural language processing",
    "cv":                           "computer vision",
    "fine tuning":                  "model fine-tuning",
    "finetune":                     "model fine-tuning",
    "finetuning":                   "model fine-tuning",
    "fine-tune":                    "model fine-tuning",
    "mlops":                        "mlops",
    "ml ops":                       "mlops",
    "keras":                        "tensorflow",    # Keras is part of TF
    "tf":                           "tensorflow",
    "torch":                        "pytorch",
    "hugging face":                 "transformers",
    "huggingface":                  "transformers",
    "bert":                         "transformers",
    "gpt":                          "transformers",
    "gpt-2":                        "transformers",
    "gpt-3":                        "transformers",
    "gpt-4":                        "transformers",
    "llama":                        "transformers",
    "t5":                           "transformers",
    "roberta":                      "transformers",
    "distilbert":                   "transformers",
    "xlnet":                        "transformers",
    "attention mechanism":          "transformers",
    "neural network":               "deep learning",
    "neural networks":              "deep learning",
    "deep neural network":          "deep learning",
    "dnn":                          "deep learning",
    "ann":                          "deep learning",
    "convolutional neural network": "computer vision",
    "convolutional network":        "computer vision",
    "cnn":                          "computer vision",
    "resnet":                       "computer vision",
    "vgg":                          "computer vision",
    "yolo":                         "computer vision",
    "object detection":             "computer vision",
    "image classification":         "computer vision",
    "image segmentation":           "computer vision",
    "recurrent neural network":     "natural language processing",
    "rnn":                          "natural language processing",
    "lstm":                         "natural language processing",
    "gru":                          "natural language processing",
    "text classification":          "natural language processing",
    "sentiment analysis":           "natural language processing",
    "named entity recognition":     "natural language processing",
    "ner":                          "natural language processing",
    "seq2seq":                      "natural language processing",
    "generative ai":                "machine learning",
    "gen ai":                       "machine learning",
    "reinforcement learning":       "machine learning",
    "gradient descent":             "machine learning",
    "backpropagation":              "machine learning",
    "hyperparameter tuning":        "machine learning",
    "model training":               "machine learning",
    "model deployment":             "mlops",
    "model serving":                "mlops",
    "experiment tracking":          "mlops",
    "mlflow":                       "mlops",
    "kubeflow":                     "mlops",
    "wandb":                        "mlops",
    "weights and biases":           "mlops",
    "data science":                 "machine learning",
    "statistical modeling":         "machine learning",
    "feature engineering":          "machine learning",
    "model evaluation":             "machine learning",
    # General
    "restapi":              "rest apis",
    "rest api":             "rest apis",
    "restful":              "rest apis",
    "restful api":          "rest apis",
    "restful apis":         "rest apis",
    "api":                  "rest apis",
    "oop":                  "object-oriented programming",
    "dsa":                  "data structures",
}

# Multi-target skill map: one resume keyword -> list of benchmark skills it implies
# e.g. if resume has 'lstm', it implies both 'deep learning' AND 'natural language processing'
SKILL_MULTI_MAP = {
    "lstm":                     ["deep learning", "natural language processing"],
    "rnn":                      ["deep learning", "natural language processing"],
    "gru":                      ["deep learning", "natural language processing"],
    "cnn":                      ["deep learning", "computer vision"],
    "convolutional":            ["deep learning", "computer vision"],
    "resnet":                   ["deep learning", "computer vision"],
    "yolo":                     ["deep learning", "computer vision"],
    "bert":                     ["deep learning", "natural language processing", "transformers"],
    "gpt":                      ["deep learning", "natural language processing", "transformers"],
    "llama":                    ["deep learning", "natural language processing", "transformers"],
    "transformer":              ["deep learning", "transformers"],
    "attention":                ["deep learning", "transformers"],
    "neural network":           ["deep learning", "machine learning"],
    "deep learning":            ["deep learning", "machine learning"],
    "pytorch":                  ["pytorch", "deep learning"],
    "tensorflow":               ["tensorflow", "deep learning"],
    "keras":                    ["tensorflow", "deep learning"],
    "mlflow":                   ["mlops", "machine learning"],
    "kubeflow":                 ["mlops", "machine learning"],
    "hugging face":             ["transformers", "natural language processing"],
    "huggingface":              ["transformers", "natural language processing"],
    "generative ai":            ["machine learning", "deep learning"],
    "reinforcement learning":   ["machine learning", "deep learning"],
    "scikit-learn":             ["machine learning", "python"],
    "sklearn":                  ["machine learning", "python"],
    "pandas":                   ["machine learning", "python"],
    "numpy":                    ["machine learning", "python"],
}

FUZZY_THRESHOLD = 86  # 0-100, stricter to avoid false positives like java vs javascript

# Preserve special symbols for languages like C++, C#, F# before stripping punctuation
_SPECIAL_TOKENS = {
    "c++": "cpp",
    "c#": "csharp",
    "f#": "fsharp",
    ".net": "dotnet",
    "asp.net": "asp dotnet",
}


def _clean_token(skill: str) -> str:
    """Lowercase, protect C++/C#/.NET, strip punctuation to spaces."""
    s = str(skill or "").lower().strip()
    for raw, safe in _SPECIAL_TOKENS.items():
        if s == raw:
            return safe
        s = re.sub(rf"(?<!\w){re.escape(raw)}(?!\w)", safe, s)
    s = re.sub(r"[.\-_/()]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


# Pre-normalize BOTH keys and values of SKILL_ALIASES so punctuation never breaks lookups
NORMALIZED_SKILL_ALIASES = {
    _clean_token(k): _clean_token(v) for k, v in SKILL_ALIASES.items()
}


def normalise_skill(skill: str) -> str:
    """Lowercase, normalize punctuation consistently, and resolve known aliases."""
    cleaned = _clean_token(skill)
    return NORMALIZED_SKILL_ALIASES.get(cleaned, cleaned)


# Pre-normalize SKILL_MULTI_MAP keys and implied lists for fast, accurate reverse lookup
NORMALIZED_MULTI_MAP = {
    normalise_skill(k): [normalise_skill(s) for s in v]
    for k, v in SKILL_MULTI_MAP.items()
}


def skill_in_resume(benchmark_skill: str, resume_skills: list) -> bool:
    """
    Accurate 4-layer skill matching with zero substring false positives
    (e.g. 'r' will NOT match 'react', 'java' will NOT match 'javascript', 'go' will NOT match 'mongodb'):
    1. Exact normalized match
    2. Word-boundary token containment (only for terms >= 3 chars)
    3. SKILL_MULTI_MAP implied skill lookup
    4. Strict fuzzy ratio fallback (only for terms >= 5 chars)
    """
    b_norm = normalise_skill(benchmark_skill)
    if not b_norm:
        return False

    for resume_skill in resume_skills:
        r_norm = normalise_skill(str(resume_skill))
        if not r_norm:
            continue

        # Layer 1 - exact match after consistent normalization
        if b_norm == r_norm:
            return True

        # Layer 2 - word-boundary containment (prevents 'r' in 'react', 'java' in 'javascript', 'go' in 'mongodb')
        shorter, longer = (b_norm, r_norm) if len(b_norm) <= len(r_norm) else (r_norm, b_norm)
        if len(shorter) >= 3 and re.search(rf"(?<!\w){re.escape(shorter)}(?!\w)", longer):
            return True

        # Layer 3 - SKILL_MULTI_MAP: check if this resume skill implies the benchmark skill
        if r_norm in NORMALIZED_MULTI_MAP and b_norm in NORMALIZED_MULTI_MAP[r_norm]:
            return True

        # Layer 4 - strict fuzzy fallback (only for longer terms to avoid short-word collisions)
        if len(b_norm) >= 5 and len(r_norm) >= 5:
            if fuzz.ratio(b_norm, r_norm) >= FUZZY_THRESHOLD:
                return True

    return False


# =============================================================================
# FIX 2 - SMART JD FILTER (conditional on JD length)
# =============================================================================
JD_MIN_WORDS = 80    # only filter if JD is at least this long
JD_MIN_SKILLS = 6    # always keep at least this many skills


def filter_skills_by_jd(benchmark_skills: list, job_description: str) -> list:
    """
    FIX 2: Only filter benchmark skills against JD if JD is meaningful (>=80 words).
    Uses word-level matching (not exact substring) so partial matches work.
    Always keeps a minimum number of skills to prevent score collapse.
    """
    if not job_description:
        return benchmark_skills  # No JD - use full benchmark

    word_count = len(job_description.split())

    if word_count < JD_MIN_WORDS:
        # JD too short - skip filter entirely to avoid destroying the score
        print(f"Flask: JD too short ({word_count} words < {JD_MIN_WORDS}) - skipping JD filter")
        return benchmark_skills

    print(f"Flask: Applying JD filter ({word_count} words in JD)")
    jd_lower = job_description.lower()

    filtered = []
    for skill in benchmark_skills:
        skill_name = skill["name"].lower()
        skill_words = [w for w in skill_name.split() if len(w) > 3]

        # Match if ANY meaningful word of the skill name appears in JD
        any_word_match = any(w in jd_lower for w in skill_words)
        # OR exact substring match (e.g. "react" in JD)
        direct_match = skill_name in jd_lower
        # OR normalised skill alias in JD
        norm_match = normalise_skill(skill["name"]) in jd_lower

        if any_word_match or direct_match or norm_match:
            filtered.append(skill)

    # Safety net - if filter is too aggressive, restore top-importance skills
    if len(filtered) < JD_MIN_SKILLS:
        excluded = [s for s in benchmark_skills if s not in filtered]
        # Sort by postings weight descending, take enough to reach minimum
        by_importance = sorted(excluded, key=lambda x: x.get("postings", 0), reverse=True)
        needed = JD_MIN_SKILLS - len(filtered)
        filtered += by_importance[:needed]
        print(f"Flask: Safety net added {needed} skills to meet minimum of {JD_MIN_SKILLS}")

    print(f"Flask: JD filter kept {len(filtered)}/{len(benchmark_skills)} skills")
    return filtered


# =============================================================================
# SKILL EXTRACTION FROM RESUME TEXT (SkillNER + regex fallback)
# =============================================================================
SKILL_KEYWORDS = [
    # Modern / LLM / GenAI
    "rag", "langchain", "fine-tuning", "prompt engineering", "transformers", "llm", "llms",
    "vector database", "pinecone", "chromadb", "generative ai", "gen ai",
    "retrieval augmented generation",
    # ML / AI core
    "deep learning", "machine learning", "reinforcement learning", "supervised learning",
    "unsupervised learning", "self-supervised learning", "transfer learning",
    "neural network", "neural networks", "deep neural network",
    # Architectures (paper-level)
    "convolutional neural network", "cnn", "recurrent neural network", "rnn",
    "lstm", "gru", "transformer", "attention mechanism", "bert", "gpt",
    "gpt-2", "gpt-3", "gpt-4", "roberta", "distilbert", "xlnet", "t5",
    "llama", "mistral", "falcon", "resnet", "vgg", "alexnet", "inception",
    "yolo", "diffusion model", "gan", "variational autoencoder", "vae",
    # NLP terms
    "natural language processing", "nlp", "text classification", "sentiment analysis",
    "named entity recognition", "ner", "seq2seq", "machine translation",
    "question answering", "text summarization", "language model",
    # Computer vision terms
    "computer vision", "object detection", "image classification", "image segmentation",
    "semantic segmentation", "instance segmentation", "pose estimation",
    "optical character recognition", "ocr",
    # ML Frameworks
    "pytorch", "tensorflow", "keras", "jax", "flax", "scikit-learn", "sklearn",
    "xgboost", "lightgbm", "catboost", "hugging face", "huggingface",
    # Data science
    "pandas", "numpy", "scipy", "matplotlib", "seaborn", "plotly",
    "data analysis", "data science", "statistical modeling", "feature engineering",
    "model evaluation", "hyperparameter tuning", "cross-validation",
    # MLOps
    "mlops", "mlflow", "wandb", "kubeflow", "airflow", "model deployment",
    "model serving", "experiment tracking", "data pipeline",
    # Languages
    "javascript", "typescript", "python", "java", "c++", "c#", "go", "rust",
    "php", "ruby", "kotlin", "swift", "dart", "scala", "r", "bash", "shell",
    # Frontend
    "react", "vue", "angular", "svelte", "next.js", "html", "css", "tailwind",
    "sass", "scss", "webpack", "vite", "redux", "zustand", "mobx",
    # Backend
    "node.js", "express", "django", "flask", "fastapi", "spring", "laravel",
    "graphql", "rest", "grpc", "websocket",
    # Databases
    "sql", "postgres", "postgresql", "mysql", "mongodb", "redis", "sqlite",
    "cassandra", "dynamodb", "firebase", "supabase", "prisma", "sequelize",
    # Cloud & DevOps
    "aws", "gcp", "azure", "docker", "kubernetes", "terraform", "ansible",
    "jenkins", "ci/cd", "linux", "nginx", "cloudflare", "vercel", "heroku",
    "netlify", "lambda", "s3", "serverless",
    # Testing
    "jest", "cypress", "playwright", "selenium", "vitest", "mocha", "chai",
    # Tooling
    "git", "github", "jira", "confluence", "figma", "agile", "scrum",
    # APIs
    "api", "apis", "http", "oauth", "jwt", "graphql", "rest api"
]


def extract_skills_from_text(text: str) -> list:
    found = []

    # 1. SkillNER matching
    if skill_extractor:
        try:
            annotations = skill_extractor.annotate(text)
            results = annotations.get("results", {})
            for match_type in ["full_matches", "ngram_scored"]:
                for match in results.get(match_type, []):
                    skill_id = match.get("skill_id")
                    if skill_id in SKILL_DB:
                        name = SKILL_DB[skill_id].get("skill_name")
                        found.append(name.lower())
        except Exception as e:
            print(f"Flask SkillNER: Annotation query failed: {e}")

    # 2. Local regex matching (catches modern keywords SkillNER may miss)
    text_lower = text.lower()
    for skill in SKILL_KEYWORDS:
        pattern = rf"(?<!\w){re.escape(skill)}(?!\w)"
        if re.search(pattern, text_lower):
            found.append(skill.lower())

    return list(set(found))


# =============================================================================
# EMSI API CALLER
# =============================================================================
def match_local_occupation(resolved_role: str) -> dict:
    """Match resolved role to local fallback DB."""
    # Try direct key match first (since resolve_role already returns the right key)
    if resolved_role in LOCAL_LIGHTCAST_FALLBACK:
        return {
            "title": LOCAL_LIGHTCAST_FALLBACK[resolved_role]["title"],
            "skills": LOCAL_LIGHTCAST_FALLBACK[resolved_role]["skills"]
        }
    # Keyword fallback
    norm = resolved_role.lower()
    for name, data in LOCAL_LIGHTCAST_FALLBACK.items():
        if any(kw in norm for kw in data["keywords"]):
            return {"title": data["title"], "skills": data["skills"]}
    # Default
    default = LOCAL_LIGHTCAST_FALLBACK["Software Developers"]
    return {"title": default["title"], "skills": default["skills"]}


def get_emsi_profile(resolved_role: str) -> dict:
    local = match_local_occupation(resolved_role)

    client_id     = os.getenv("LIGHTCAST_CLIENT_ID", "").strip()
    client_secret = os.getenv("LIGHTCAST_CLIENT_SECRET", "").strip()

    if not client_id or not client_secret:
        print(f"Flask EMSI: No credentials - using local fallback for: {local['title']}")
        return local

    print("Flask EMSI: Credentials found - authenticating...")

    try:
        auth_resp = requests.post(
            "https://auth.emsicloud.com/connect/token",
            data={
                "client_id":     client_id,
                "client_secret": client_secret,
                "grant_type":    "client_credentials",
                "scope":         "benchmark"
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=5
        )

        if auth_resp.status_code != 200:
            print(f"Flask EMSI: Auth failed {auth_resp.status_code} - local fallback")
            return local

        token = auth_resp.json().get("access_token")
        if not token:
            return local

        print(f"Flask EMSI: Querying live benchmark for: {resolved_role}")
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type":  "application/json"
        }
        benchmark_resp = requests.post(
            "https://api.lightcast.io/benchmark/skills",
            json={"filter": {"title": resolved_role}},
            headers=headers,
            timeout=6
        )

        if benchmark_resp.status_code != 200:
            print(f"Flask EMSI: Benchmark API {benchmark_resp.status_code} - local fallback")
            return local

        res_data  = benchmark_resp.json().get("data", {})
        demand    = res_data.get("demand", {})
        spec_skills = demand.get("specializedSkills", []) or []
        comm_skills = demand.get("commonSkills", []) or []

        skills = []
        for s in spec_skills:
            if s.get("name"):
                skills.append({"name": s["name"], "postings": int(s.get("postings", 100))})
        for s in comm_skills:
            if s.get("name"):
                skills.append({"name": s["name"], "postings": int(s.get("postings", 50))})

        if not skills:
            print("Flask EMSI: Empty skills - local fallback")
            return local

        print(f"Flask EMSI: Live API returned {len(skills)} skills")
        return {"title": resolved_role, "skills": skills}

    except Exception as e:
        print(f"Flask EMSI: API error - {e} - local fallback")
        return local


# =============================================================================
# HYBRID ATS HELPERS — JD EXTRACTION, EMBEDDINGS, DOMAIN KEYWORDS
# =============================================================================
ROLE_DOMAIN_KEYWORDS = {
    "machine learning engineer": [
        "deep learning", "neural", "machine learning", "ai", "model", "training",
        "bert", "gpt", "transformer", "cnn", "rnn", "lstm", "reinforcement",
        "nlp", "computer vision", "generative", "diffusion", "classification",
        "regression", "optimization", "pytorch", "tensorflow", "mlops", "llm", "rag"
    ],
    "data scientists": [
        "data", "statistical", "analysis", "model", "prediction", "machine learning",
        "regression", "classification", "clustering", "deep learning", "sql",
        "pandas", "numpy", "experiment", "a/b testing", "visualization", "analytics"
    ],
    "web developers (frontend engineer)": [
        "web", "frontend", "react", "javascript", "typescript", "ui", "ux",
        "performance", "accessibility", "css", "html", "responsive", "component",
        "next.js", "tailwind", "state management", "rendering", "lighthouse"
    ],
    "software quality assurance analysts (backend engineer)": [
        "backend", "api", "rest", "graphql", "database", "sql", "postgresql",
        "mongodb", "redis", "microservice", "node.js", "python", "express",
        "fastapi", "django", "authentication", "scalability", "latency", "caching", "queue"
    ],
    "software developers": [
        "software", "algorithm", "system", "architecture", "performance",
        "distributed", "scalable", "microservice", "database", "full stack",
        "api", "testing", "ci/cd", "git", "agile", "backend", "frontend"
    ],
    "computer network architects (devops / cloud)": [
        "cloud", "network", "distributed", "infrastructure", "kubernetes",
        "docker", "container", "deployment", "reliability", "scalability",
        "terraform", "ci/cd", "aws", "azure", "gcp", "monitoring", "linux", "terraform"
    ],
    "it project managers (product manager)": [
        "product", "roadmap", "stakeholder", "agile", "scrum", "sprint",
        "kpi", "metrics", "conversion", "retention", "a/b testing", "user research",
        "launch", "prioritization", "backlog", "cross-functional", "strategy", "jira"
    ],
    "graphic designers (ui/ux designer)": [
        "design", "figma", "wireframe", "prototype", "usability", "user research",
        "ui", "ux", "interaction", "accessibility", "design system", "typography",
        "visual", "user flow", "persona", "journey"
    ],
    "computer systems analysts": [
        "systems", "requirements", "business analysis", "architecture", "sql",
        "workflow", "stakeholder", "documentation", "data analysis", "process",
        "integration", "erp", "reporting", "solution"
    ],
}

_STOPWORDS_TFIDF = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "will",
    "have", "has", "had", "our", "your", "you", "their", "they", "them", "about", "into",
    "over", "under", "more", "most", "such", "also", "been", "being", "can", "could",
    "should", "would", "may", "might", "must", "including", "using", "used", "work",
    "working", "experience", "strong", "ability", "skills", "team", "role", "job",
    "position", "company", "looking", "seeking", "ideal", "candidate", "responsibilities",
    "requirements", "qualifications", "preferred", "required", "years", "plus"
}


def extract_jd_requirements(job_description: str, target_job_title: str = "") -> dict:
    """
    Extract structured required_skills, preferred_skills, soft_skills, and job_title
    from a Job Description.
    1. Primary: Gemini 2.5 Flash JSON extraction (works across ALL industries, not just web dev).
    2. Fallback: Deterministic NLP + SkillNER + section-header split (Required vs Preferred).
    """
    jd_clean = (job_description or "").strip()
    if len(jd_clean.split()) < 20:
        return None

    # 1. Try Gemini structured extraction (used ONLY for extraction, never for guessing a score)
    if GEMINI_API_KEY and genai:
        try:
            extraction_prompt = f"""Extract structured hiring requirements from this Job Description.
Target title hint: "{target_job_title or 'Not specified'}"

Job Description:
\"\"\"
{jd_clean[:6000]}
\"\"\"

Return ONLY a valid raw JSON object with this exact schema (no markdown fences, no commentary):
{{
  "job_title": "string (concise role title from the JD)",
  "required_skills": ["list of 5-15 concrete hard skills, technologies, tools, or domain competencies explicitly required"],
  "preferred_skills": ["list of 0-8 nice-to-have / bonus / preferred technical skills"],
  "soft_skills": ["list of 0-5 key soft skills or methodologies e.g. Agile, Cross-functional Collaboration"]
}}
Keep each skill concise (1-3 words, e.g. "Python", "PyTorch", "REST APIs", "Docker", "SQL"). Do not duplicate skills across lists."""

            model = genai.GenerativeModel(
                model_name="gemini-2.5-flash",
                generation_config={"response_mime_type": "application/json", "temperature": 0.0}
            )
            resp = model.generate_content(extraction_prompt)
            raw_text = (resp.text or "").strip()
            # Strip accidental markdown fences if present
            raw_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text, flags=re.IGNORECASE).strip()
            parsed = json.loads(raw_text)

            req_skills = [str(s).strip() for s in (parsed.get("required_skills") or []) if str(s).strip()]
            pref_skills = [str(s).strip() for s in (parsed.get("preferred_skills") or []) if str(s).strip()]
            soft_skills = [str(s).strip() for s in (parsed.get("soft_skills") or []) if str(s).strip()]

            if len(req_skills) + len(pref_skills) >= 3:
                print(f"Flask JD Extract (Gemini): {len(req_skills)} required, {len(pref_skills)} preferred, {len(soft_skills)} soft")
                return {
                    "job_title": str(parsed.get("job_title") or target_job_title or "").strip(),
                    "required_skills": req_skills[:15],
                    "preferred_skills": pref_skills[:8],
                    "soft_skills": soft_skills[:5],
                    "source": "gemini"
                }
        except Exception as e:
            print(f"Flask JD Extract: Gemini failed ({e}) - using local NLP extractor")

    # 2. Local deterministic fallback: split JD into Required vs Preferred sections
    pref_split = re.split(
        r"\b(?:preferred qualifications?|nice to have|bonus(?:\s+points?)?|good to have|desired skills?|plus if you)\b",
        jd_clean,
        maxsplit=1,
        flags=re.IGNORECASE
    )
    req_text = pref_split[0]
    pref_text = pref_split[1] if len(pref_split) > 1 else ""

    req_found = extract_skills_from_text(req_text)
    pref_found = [s for s in extract_skills_from_text(pref_text) if s not in req_found] if pref_text else []

    if len(req_found) + len(pref_found) >= 3:
        print(f"Flask JD Extract (Local NLP): {len(req_found)} required, {len(pref_found)} preferred")
        return {
            "job_title": target_job_title or "",
            "required_skills": [s.title() if len(s) > 3 else s.upper() for s in req_found[:15]],
            "preferred_skills": [s.title() if len(s) > 3 else s.upper() for s in pref_found[:8]],
            "soft_skills": [],
            "source": "local_nlp"
        }

    return None


def _cosine_similarity(vec_a: list, vec_b: list) -> float:
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


def _tfidf_cosine_score(text_a: str, text_b: str) -> float:
    """Pure-Python deterministic TF-IDF / token cosine similarity fallback (0-100)."""
    def tokenize(t):
        words = re.findall(r"[a-z][a-z0-9+#.-]{1,}", (t or "").lower())
        return [w for w in words if len(w) > 2 and w not in _STOPWORDS_TFIDF]

    tok_a = tokenize(text_a)
    tok_b = tokenize(text_b)
    if not tok_a or not tok_b:
        return 0.0

    cnt_a = Counter(tok_a)
    cnt_b = Counter(tok_b)
    vocab = set(cnt_a.keys()) | set(cnt_b.keys())

    # Sublinear TF weighting
    vec_a = [1.0 + math.log(cnt_a[w]) if cnt_a[w] > 0 else 0.0 for w in vocab]
    vec_b = [1.0 + math.log(cnt_b[w]) if cnt_b[w] > 0 else 0.0 for w in vocab]
    sim = _cosine_similarity(vec_a, vec_b)
    # Typical resume-vs-JD lexical cosine ranges 0.05..0.55; map cleanly to 0..100
    calibrated = max(0.0, min(100.0, ((sim - 0.05) / 0.45) * 100.0))
    return round(calibrated, 1)


def compute_semantic_alignment(resume_text: str, target_text: str) -> tuple:
    """
    Computes semantic alignment (0-100) between resume content and JD / role profile.
    Primary: Gemini text embeddings (dense cosine similarity calibrated to 0-100).
    Fallback: Pure-Python sublinear TF-IDF cosine similarity.
    Returns: (score_0_to_100, method_name)
    """
    if not resume_text.strip() or not target_text.strip():
        return 0.0, "none"

    if GEMINI_API_KEY and genai:
        for embed_model in ("models/gemini-embedding-001", "models/text-embedding-004"):
            try:
                res_a = genai.embed_content(
                    model=embed_model,
                    content=resume_text[:6000],
                    task_type="semantic_similarity"
                )
                res_b = genai.embed_content(
                    model=embed_model,
                    content=target_text[:6000],
                    task_type="semantic_similarity"
                )
                vec_a = res_a.get("embedding")
                vec_b = res_b.get("embedding")
                if vec_a and vec_b and len(vec_a) == len(vec_b):
                    raw_sim = _cosine_similarity(vec_a, vec_b)
                    # gemini-embedding-001 cosine similarity typically spans [0.55, 0.92]
                    calibrated = max(0.0, min(100.0, ((raw_sim - 0.55) / 0.37) * 100.0))
                    print(f"Flask Embeddings ({embed_model}): raw={raw_sim:.3f} -> calibrated={calibrated:.1f}%")
                    return round(calibrated, 1), "gemini"
            except Exception as e:
                print(f"Flask Embeddings ({embed_model}) failed: {e}")

    tfidf_score = _tfidf_cosine_score(resume_text, target_text)
    print(f"Flask Embeddings (TF-IDF fallback): {tfidf_score:.1f}%")
    return tfidf_score, "tfidf"


def _compute_domain_evidence_score(resolved_role: str, experiences_raw, projects_raw, publications_raw) -> float:
    """
    Evaluates how strongly the candidate's Experience, Projects, and Publications
    demonstrate hands-on work in the target role domain (0-100).
    """
    role_key = resolved_role.lower()
    domain_keywords = []
    for k, v in ROLE_DOMAIN_KEYWORDS.items():
        if k in role_key or role_key in k:
            domain_keywords = v
            break
    if not domain_keywords:
        domain_keywords = ROLE_DOMAIN_KEYWORDS["software developers"]

    combined = []
    if isinstance(experiences_raw, list):
        for e in experiences_raw:
            if isinstance(e, dict):
                combined.append(f"{e.get('role', '')} {e.get('company', '')} {e.get('summary', '')} {e.get('description', '')} {' '.join(e.get('points', []))}")
            elif isinstance(e, str):
                combined.append(e)
    if isinstance(projects_raw, list):
        for p in projects_raw:
            if isinstance(p, dict):
                combined.append(f"{p.get('title', '')} {p.get('technologies', '')} {p.get('description', '')} {p.get('summary', '')} {' '.join(p.get('points', []))}")
            elif isinstance(p, str):
                combined.append(p)
    if isinstance(publications_raw, list):
        for pub in publications_raw:
            if isinstance(pub, dict):
                combined.append(f"{pub.get('title', '')} {pub.get('description', '')} {pub.get('journal', '')}")
            elif isinstance(pub, str):
                combined.append(pub)

    text_lower = " ".join(combined).lower()
    if not text_lower.strip():
        return 0.0

    hits = sum(1 for kw in domain_keywords if re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", text_lower))
    # Hitting 6+ distinct domain keywords across experience/projects/publications = 100%
    return round(min(100.0, (hits / 6.0) * 100.0), 1)


# =============================================================================
# FLASK ENDPOINT - /api/ats/parse-score (UNIFIED HYBRID ATS ENGINE)
# =============================================================================
@app.route("/api/ats/parse-score", methods=["POST"])
def parse_and_score():
    try:
        payload          = request.get_json(force=True) or {}
        resume_text      = str(payload.get("resume_text", "")).strip()[:25000]
        job_description  = str(payload.get("job_description", "")).strip()[:15000]
        target_job_title = str(payload.get("target_job_title", "")).strip()[:200]
        publications_raw = payload.get("publications", [])
        projects_raw     = payload.get("projects", [])
        experiences_raw  = payload.get("experiences", [])
        local_quality    = payload.get("local_quality") or {}

        if not resume_text:
            return jsonify({
                "score": 0, "mode": "empty",
                "occupationName": "Not Detected", "detectedRole": "Not Detected",
                "matchedSkills": [], "missingSkills": [],
                "requiredMatched": [], "requiredMissing": [],
                "preferredMatched": [], "preferredMissing": [],
                "weightedBreakdown": [], "scoreBreakdown": {}, "weights": {}
            })

        # ── Step 1: Extract all skills from resume text + explicit skills_array ──
        resume_skills = extract_skills_from_text(resume_text)
        skills_array = payload.get("skills_array", [])
        if isinstance(skills_array, list) and skills_array:
            for s in skills_array:
                if isinstance(s, str) and s.strip():
                    resume_skills.append(s.strip().lower())
            resume_skills = list(set(resume_skills))

        # ── Step 2: Determine Mode — JD Hybrid vs Role Benchmark ─────────────
        jd_extracted = extract_jd_requirements(job_description, target_job_title)
        has_jd = jd_extracted is not None

        effective_title = target_job_title or (jd_extracted.get("job_title") if has_jd else "")
        resolved_role = resolve_role(effective_title) if effective_title else _detect_role_fallback(resume_text)

        matched_skills = []
        missing_skills = []
        required_matched = []
        required_missing = []
        preferred_matched = []
        preferred_missing = []
        weighted_breakdown = []

        if has_jd:
            # ── JD-Driven Weighted Matching (Required=2.0, Preferred=1.0, Soft=0.5) ──
            weighted_items = []
            for s in jd_extracted["required_skills"]:
                weighted_items.append({"name": s, "weight": 2.0, "tier": "Required"})
            for s in jd_extracted["preferred_skills"]:
                weighted_items.append({"name": s, "weight": 1.0, "tier": "Preferred"})
            for s in jd_extracted.get("soft_skills", []):
                weighted_items.append({"name": s, "weight": 0.5, "tier": "Soft Skill"})

            total_weight = 0.0
            matched_weight = 0.0

            for item in weighted_items:
                name = item["name"]
                w = item["weight"]
                tier = item["tier"]
                matched = skill_in_resume(name, resume_skills)
                total_weight += w
                if matched:
                    matched_weight += w
                    matched_skills.append(name)
                    if tier == "Required":
                        required_matched.append(name)
                    elif tier == "Preferred":
                        preferred_matched.append(name)
                else:
                    missing_skills.append(name)
                    if tier == "Required":
                        required_missing.append(name)
                    elif tier == "Preferred":
                        preferred_missing.append(name)

                weighted_breakdown.append({
                    "name": str(name),
                    "importance": float(w),
                    "tier": tier,
                    "matched": bool(matched)
                })

            skills_pct = round((matched_weight / (total_weight or 1.0)) * 100.0, 1)
            occupation_label = jd_extracted.get("job_title") or target_job_title or resolved_role
            target_text_for_embedding = job_description
        else:
            # ── Role Benchmark Mode (EMSI / Lightcast postings weighted) ──────
            profile = get_emsi_profile(resolved_role)
            total_postings = 0
            matched_postings = 0

            for sk in profile["skills"]:
                name = sk["name"]
                postings = int(sk["postings"])
                matched = skill_in_resume(name, resume_skills)
                total_postings += postings
                if matched:
                    matched_postings += postings
                    matched_skills.append(name)
                    required_matched.append(name)
                else:
                    missing_skills.append(name)
                    required_missing.append(name)

                weighted_breakdown.append({
                    "name": str(name),
                    "importance": float(postings),
                    "tier": "Benchmark",
                    "matched": bool(matched)
                })

            skills_pct = round((matched_postings / (total_postings or 1)) * 100.0, 1)
            occupation_label = str(profile["title"])
            target_text_for_embedding = f"{occupation_label}. Key skills: {', '.join(sk['name'] for sk in profile['skills'])}"

        # ── Step 3: Semantic & Domain Alignment (0-100) ──────────────────────
        embed_score, embed_method = compute_semantic_alignment(resume_text, target_text_for_embedding)
        domain_evidence = _compute_domain_evidence_score(
            resolved_role, experiences_raw, projects_raw, publications_raw
        )
        # Blend embedding similarity (65%) + concrete domain evidence in exp/projects/pubs (35%)
        semantic_alignment = round((embed_score * 0.65) + (domain_evidence * 0.35), 1)

        # ── Step 4: Content & Impact + Structure & Format (0-100 each) ───────
        # Use frontend calibrated breakdown if provided; otherwise estimate cleanly from text
        if isinstance(local_quality, dict) and "contentScore" in local_quality:
            content_impact = float(local_quality.get("contentScore", 0))
            sections_score = float(local_quality.get("sectionsScore", 0))
            formatting_score = float(local_quality.get("formattingScore", 0))
            structure_format = round((sections_score * 0.55) + (formatting_score * 0.45), 1)
        else:
            # Standalone fallback if called directly without local_quality
            word_count = len(resume_text.split())
            has_metrics = len(re.findall(r"\d+\s*%|\$\d+|\b\d+x\b", resume_text, flags=re.IGNORECASE))
            content_impact = round(min(100.0, 40.0 + has_metrics * 12.0), 1)
            structure_format = round(min(100.0, (word_count / 350.0) * 100.0), 1)

        # ── Step 5: Calibrated, Strictly Bounded 0–100 Composite Score ───────
        if has_jd:
            weights = {
                "skillsMatch": 40,
                "semanticAlignment": 20,
                "contentImpact": 25,
                "structureFormat": 15
            }
        else:
            weights = {
                "skillsMatch": 35,
                "semanticAlignment": 15,
                "contentImpact": 30,
                "structureFormat": 20
            }

        final_score = round(
            (skills_pct * weights["skillsMatch"] / 100.0)
            + (semantic_alignment * weights["semanticAlignment"] / 100.0)
            + (content_impact * weights["contentImpact"] / 100.0)
            + (structure_format * weights["structureFormat"] / 100.0)
        )
        final_score = max(0, min(100, int(final_score)))

        print(
            f"Flask ATS ({'JD_HYBRID' if has_jd else 'ROLE_BENCHMARK'}): "
            f"skills={skills_pct}% | semantic={semantic_alignment}% ({embed_method}) | "
            f"content={content_impact}% | format={structure_format}% -> FINAL={final_score}%"
        )

        return jsonify({
            "score":             final_score,
            "mode":              "jd_hybrid" if has_jd else "role_benchmark",
            "occupationName":    str(occupation_label),
            "detectedRole":      str(resolved_role),
            "matchedSkills":     matched_skills,
            "missingSkills":     missing_skills,
            "requiredMatched":   required_matched,
            "requiredMissing":   required_missing,
            "preferredMatched":  preferred_matched,
            "preferredMissing":  preferred_missing,
            "weightedBreakdown": weighted_breakdown,
            "jdExtracted":       has_jd,
            "jdSource":          jd_extracted.get("source") if has_jd else "benchmark",
            "embeddingUsed":     embed_method,
            "weights":           weights,
            "scoreBreakdown": {
                "skillsMatch":       round(skills_pct, 1),
                "semanticAlignment": round(semantic_alignment, 1),
                "contentImpact":     round(content_impact, 1),
                "structureFormat":   round(structure_format, 1),
            }
        })

    except Exception as e:
        import traceback
        print(f"Flask: Unhandled error - {e}")
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


def _detect_role_fallback(text: str) -> str:
    """Detect role from resume text - only used when no target title is provided."""
    ROLE_TITLE_PATTERNS = [
        (["software engineer", "software developer", "full stack", "fullstack", "sde", "swe"], "Software Developers"),
        (["frontend", "front-end", "react developer", "ui developer", "javascript developer"], "Web Developers (Frontend Engineer)"),
        (["backend", "back-end", "api developer", "node developer", "server-side"], "Software Quality Assurance Analysts (Backend Engineer)"),
        (["devops", "cloud engineer", "platform engineer", "site reliability", "sre", "infrastructure"], "Computer Network Architects (DevOps / Cloud)"),
        (["machine learning engineer", "ml engineer", "ai engineer", "deep learning engineer"], "Machine Learning Engineer"),
        (["data scientist", "data analyst", "research scientist"], "Data Scientists"),
        (["product manager", "project manager", "scrum master", "program manager", "pm"], "IT Project Managers (Product Manager)"),
        (["ui/ux", "ux designer", "ui designer", "product designer", "graphic designer"], "Graphic Designers (UI/UX Designer)"),
        (["systems analyst", "business analyst", "solution architect", "technical analyst"], "Computer Systems Analysts"),
    ]
    text_lower = text.lower()
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    for line in lines[:8]:
        line_lower = line.lower()
        for patterns, role_name in ROLE_TITLE_PATTERNS:
            if any(p in line_lower for p in patterns):
                return role_name
    for patterns, role_name in ROLE_TITLE_PATTERNS:
        if any(p in text_lower for p in patterns):
            return role_name
    return "Software Developers"


# =============================================================================
# HEALTH CHECK
# =============================================================================
@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model": "en_core_web_sm"})


# =============================================================================
# AI ASSISTANT ENDPOINT (Draftbot via Gemini)
# =============================================================================
@app.route("/api/ai/chat", methods=["POST"])
def ai_chat():
    try:
        if not GEMINI_API_KEY:
            return jsonify({"reply": "AI is currently unavailable (Missing API key in .env).", "suggestions": None})

        payload = request.get_json(force=True) or {}
        user_message = payload.get("message", "").strip()
        resume_data = payload.get("resumeData") or {}
        history = payload.get("history", [])

        # Format history for Gemini
        formatted_history = []
        for msg in history:
            role = "user" if msg["role"] == "user" else "model"
            if msg["content"].strip():
                formatted_history.append({"role": role, "parts": [msg["content"]]})

        # System Instructions
        system_instruction = (
            "You are Draftbot, an expert technical resume coach and ATS optimizer. "
            "Your goal is to help the user improve their resume. Be concise, actionable, and encouraging. "
            "When rewriting bullet points, always use the 'Action + Context + Result (Metric)' format (e.g., 'Optimized API response time by 40% using Redis caching...'). "
            "When suggesting skills, focus on high-impact hard skills relevant to their target role. "
            "IMPORTANT: If you suggest a specific edit to the professional summary, format your reply so it clearly contains the suggested text, because the frontend might try to extract it. "
            "You have access to the user's active resume data. Refer to it when giving advice."
        )

        # Append resume context to the current prompt (injected silently)
        import json
        resume_context = f"\n\n--- ACTIVE RESUME DATA ---\n{json.dumps(resume_data, indent=2)}\n-------------------------"
        prompt_with_context = f"{user_message}{resume_context}"

        # Initialize the model (using gemini-2.5-flash for fast chat responses)
        model = genai.GenerativeModel(
            model_name="gemini-2.5-flash",
            system_instruction=system_instruction
        )
        
        chat = model.start_chat(history=formatted_history)
        response = chat.send_message(prompt_with_context)
        
        reply_text = response.text

        # Try to extract a summary suggestion if the user asked about their summary
        suggestions = None
        if "summary" in user_message.lower():
            # Very basic extraction: if the AI provides a quoted block or a clear suggestion, we can pass it to the UI
            # For simplicity, we just pass the full response text as the content, but the UI handles applying it.
            # A better approach would use structured output (JSON schema), but this works for the basic flow.
            # We'll just look for quotes if they exist, otherwise provide the whole text minus some conversational filler.
            content_match = re.search(r'"([^"]*)"', reply_text)
            if content_match and len(content_match.group(1)) > 50:
                suggestions = {"type": "summary", "content": content_match.group(1).strip()}
            elif len(reply_text.split()) > 10 and not reply_text.startswith("I'm sorry"):
                # Clean up intro text like "Here is a suggestion:"
                clean_content = re.sub(r'^.*?(?:\:|Here is).*?\n+', '', reply_text, flags=re.IGNORECASE | re.DOTALL).strip()
                if len(clean_content) > 30:
                    suggestions = {"type": "summary", "content": clean_content}

        return jsonify({
            "reply": reply_text,
            "suggestions": suggestions
        })

    except Exception as e:
        print(f"Flask AI Chat Error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({"reply": f"Sorry, I encountered an internal error: {str(e)}", "suggestions": None}), 500



if __name__ == "__main__":
    port = int(os.getenv("PORT", 5001))
    print(f"Flask ATS Scorer starting on port {port}...")
    app.run(host="0.0.0.0", port=port, debug=True)
