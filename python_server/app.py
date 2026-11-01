# -*- coding: utf-8 -*-
import sys
import os
import re

# Force UTF-8 output so Windows console doesn't crash on any Unicode in print()
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except AttributeError:
        pass  # Python < 3.7

from flask import Flask, request, jsonify
from flask_cors import CORS
import requests
import spacy
from spacy.matcher import PhraseMatcher
from dotenv import load_dotenv
from thefuzz import fuzz

# Load SkillNER packages
from skillNer.general_params import SKILL_DB
from skillNer.skill_extractor_class import SkillExtractor

import google.generativeai as genai

# -- Load environment variables from ROOT .env (not python_server/.env) -------
_ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_ENV_PATH = os.path.join(_ROOT_DIR, ".env")
load_dotenv(dotenv_path=_ENV_PATH)

# Configure Gemini AI
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
else:
    print("WARNING: GEMINI_API_KEY not found in root .env file")

app = Flask(__name__)
CORS(app)

# -- Load spaCy model ---------------------------------------------------------
try:
    nlp = spacy.load("en_core_web_sm")
    print("Flask: spaCy en_core_web_sm loaded successfully.")
except Exception as e:
    print(f"Flask: spaCy model load failed: {e}. Attempting download...")
    os.system("python -m spacy download en_core_web_sm")
    nlp = spacy.load("en_core_web_sm")

# -- Initialize SkillExtractor ------------------------------------------------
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

FUZZY_THRESHOLD = 82  # 0-100, higher = stricter


def normalise_skill(skill: str) -> str:
    """Lowercase, strip punctuation, resolve known aliases."""
    s = skill.lower().strip()
    # Remove special chars and normalize spacing
    s = re.sub(r"[.\-_/]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return SKILL_ALIASES.get(s, s)


def skill_in_resume(benchmark_skill: str, resume_skills: list) -> bool:
    """
    Four-layer skill matching:
    1. Exact normalised match
    2. Substring containment
    3. SKILL_MULTI_MAP reverse lookup (e.g. 'lstm' implies 'deep learning' + 'nlp')
    4. Fuzzy ratio fallback
    """
    b_norm = normalise_skill(benchmark_skill)

    for resume_skill in resume_skills:
        r_norm = normalise_skill(str(resume_skill))
        r_raw  = str(resume_skill).lower().strip()

        # Layer 1 - exact match after normalisation
        if b_norm == r_norm:
            return True

        # Layer 2 - substring containment
        if b_norm in r_norm or r_norm in b_norm:
            return True

        # Layer 3 - SKILL_MULTI_MAP: check if this resume skill implies the benchmark skill
        # e.g. resume has 'lstm' -> implies ['deep learning', 'natural language processing']
        for multi_key, implied_skills in SKILL_MULTI_MAP.items():
            multi_norm = normalise_skill(multi_key)
            # Does the resume skill match a multi-map key?
            if r_norm == multi_norm or multi_norm in r_norm or r_raw == multi_key:
                # Does the benchmark skill appear in the implied list?
                if b_norm in [normalise_skill(s) for s in implied_skills]:
                    return True

        # Layer 4 - fuzzy ratio fallback (handles typos and minor variations)
        if len(b_norm) > 3 and len(r_norm) > 3:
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
# FLASK ENDPOINT - /api/ats/parse-score
# =============================================================================
@app.route("/api/ats/parse-score", methods=["POST"])
def parse_and_score():
    try:
        payload          = request.get_json(force=True) or {}
        resume_text      = payload.get("resume_text", "").strip()
        job_description  = payload.get("job_description", "").strip()
        target_job_title = payload.get("target_job_title", "").strip()
        # Structured sections sent separately for bonus scoring
        publications_raw    = payload.get("publications", [])
        projects_raw        = payload.get("projects", [])
        experiences_raw     = payload.get("experiences", [])

        if not resume_text:
            return jsonify({
                "score": 0, "occupationName": "Not Detected", "detectedRole": "Not Detected",
                "matchedSkills": [], "missingSkills": [], "weightedBreakdown": [],
                "scoreBreakdown": {}
            })

        # ── Step 1: Extract skills from full resume text ──────────────────────
        resume_skills = extract_skills_from_text(resume_text)
        skills_array = payload.get("skills_array", [])
        if isinstance(skills_array, list) and skills_array:
            for s in skills_array:
                if isinstance(s, str) and s.strip():
                    resume_skills.append(s.strip().lower())
            resume_skills = list(set(resume_skills))

        # ── Step 2: Resolve target role ───────────────────────────────────────
        if target_job_title:
            resolved_role = resolve_role(target_job_title)
        else:
            resolved_role = _detect_role_fallback(resume_text)

        # ── Step 3: Get EMSI benchmark profile ───────────────────────────────
        profile = get_emsi_profile(resolved_role)
        filtered_skills = filter_skills_by_jd(profile["skills"], job_description)
        profile["skills"] = filtered_skills

        # ── Step 4: EMSI skills match (60% of final score) ───────────────────
        total_postings   = 0
        matched_postings = 0
        matched_skills   = []
        missing_skills   = []
        weighted_breakdown = []

        for sk in profile["skills"]:
            name     = sk["name"]
            postings = int(sk["postings"])
            matched  = skill_in_resume(name, resume_skills)
            total_postings += postings
            if matched:
                matched_postings += postings
                matched_skills.append(name)
            else:
                missing_skills.append(name)
            weighted_breakdown.append({
                "name": str(name), "importance": float(postings), "matched": bool(matched)
            })

        emsi_pct = (matched_postings / (total_postings or 1)) * 100  # 0-100
        skills_score = emsi_pct * 0.60  # 60% weight

        # ── Step 5: PUBLICATION BONUS (up to 15 points) ──────────────────────
        # Keywords relevant to each role family for publication matching
        ROLE_PUBLICATION_KEYWORDS = {
            "machine learning engineer": [
                "deep learning", "neural", "machine learning", "ai", "model", "training",
                "bert", "gpt", "transformer", "cnn", "rnn", "lstm", "reinforcement",
                "nlp", "computer vision", "generative", "diffusion", "classification",
                "regression", "optimization", "gradient", "backpropagation"
            ],
            "data scientists": [
                "data", "statistical", "analysis", "model", "prediction", "machine learning",
                "regression", "classification", "clustering", "deep learning", "neural"
            ],
            "web developers (frontend engineer)": [
                "web", "frontend", "react", "javascript", "ui", "ux", "performance",
                "accessibility", "css", "rendering"
            ],
            "software developers": [
                "software", "algorithm", "system", "architecture", "performance",
                "distributed", "scalable", "microservice", "compiler", "database"
            ],
            "computer network architects (devops / cloud)": [
                "cloud", "network", "distributed", "infrastructure", "kubernetes",
                "container", "deployment", "reliability", "scalability"
            ],
        }

        role_key = resolved_role.lower()
        pub_keywords = []
        for k, v in ROLE_PUBLICATION_KEYWORDS.items():
            if k in role_key or role_key in k:
                pub_keywords = v
                break
        if not pub_keywords:
            pub_keywords = ROLE_PUBLICATION_KEYWORDS.get("machine learning engineer", [])

        publication_score = 0.0
        pub_count = len(publications_raw) if isinstance(publications_raw, list) else 0
        if pub_count > 0:
            # Base: having any publication = 5 points
            publication_score = 5.0
            # Check relevance of publication content to role
            pub_text = ""
            if isinstance(publications_raw, list):
                for p in publications_raw:
                    if isinstance(p, dict):
                        pub_text += f" {p.get('title', '')} {p.get('description', '')} {p.get('journal', '')}"
                    elif isinstance(p, str):
                        pub_text += f" {p}"
            pub_text_lower = pub_text.lower()
            # Count how many role keywords appear in publications
            kw_hits = sum(1 for kw in pub_keywords if kw in pub_text_lower)
            # Scale: each keyword hit = +2.5pts, cap at 20
            relevance_bonus = min(15.0, kw_hits * 2.5)
            publication_score = min(20.0, publication_score + relevance_bonus)
            print(f"Flask: Publication bonus: {publication_score:.1f}/20 ({pub_count} pubs, {kw_hits} keyword hits)")

        # ── Step 6: PROJECT BONUS (up to 15 points) ──────────────────────────
        project_score = 0.0
        if isinstance(projects_raw, list) and projects_raw:
            proj_text = ""
            for p in projects_raw:
                if isinstance(p, dict):
                    proj_text += f" {p.get('title', '')} {p.get('technologies', '')} {p.get('description', '')} {' '.join(p.get('points', []))}"
                elif isinstance(p, str):
                    proj_text += f" {p}"
            proj_text_lower = proj_text.lower()
            proj_kw_hits = sum(1 for kw in pub_keywords if kw in proj_text_lower)
            # Each relevant keyword hit in projects = 1.5 pts, cap at 15
            project_score = min(15.0, proj_kw_hits * 1.5)
            print(f"Flask: Project bonus: {project_score:.1f}/15 ({proj_kw_hits} keyword hits)")

        # ── Step 7: EXPERIENCE RELEVANCE BONUS (up to 10 points) ─────────────
        experience_score = 0.0
        if isinstance(experiences_raw, list) and experiences_raw:
            exp_text = ""
            for e in experiences_raw:
                if isinstance(e, dict):
                    exp_text += f" {e.get('role', '')} {e.get('company', '')} {e.get('summary', '')} {' '.join(e.get('points', []))}"
                elif isinstance(e, str):
                    exp_text += f" {e}"
            exp_text_lower = exp_text.lower()
            exp_kw_hits = sum(1 for kw in pub_keywords if kw in exp_text_lower)
            experience_score = min(10.0, exp_kw_hits * 1.0)
            print(f"Flask: Experience bonus: {experience_score:.1f}/10 ({exp_kw_hits} keyword hits)")

        # ── Step 8: Composite final score ─────────────────────────────────────
        # NEW MODEL: EMSI skills% is the BASE score.
        # Publications (up to +20), Projects (up to +15), Experience (up to +10) are ADDITIVE bonuses.
        # This means a strong candidate with publications & projects gets properly rewarded
        # even if their skills list doesn't contain every benchmark keyword verbatim.
        final_score = min(100, round(
            emsi_pct + publication_score + project_score + experience_score
        ))

        print(f"Flask: Base EMSI={emsi_pct:.1f}% | pub=+{publication_score:.1f} | "
              f"proj=+{project_score:.1f} | exp=+{experience_score:.1f} -> FINAL={final_score}%")

        return jsonify({
            "score":             int(final_score),
            "occupationName":    str(profile["title"]),
            "detectedRole":      str(resolved_role),
            "matchedSkills":     matched_skills,
            "missingSkills":     missing_skills,
            "weightedBreakdown": weighted_breakdown,
            "jdFiltered":        len(job_description.split()) >= JD_MIN_WORDS,
            "scoreBreakdown": {
                "skillsMatch":    round(emsi_pct, 1),
                "publications":   round(publication_score, 1),
                "projects":       round(project_score, 1),
                "experience":     round(experience_score, 1),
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
