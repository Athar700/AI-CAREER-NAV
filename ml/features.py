"""
ml/features.py
==============
Feature engineering for the Resume → Placement Outcome Predictor.

This file is the SINGLE SOURCE OF TRUTH for the feature vector schema.
Both training (generate_synthetic.py, train.py) and serving (5_predict.py)
use this module — never inline features elsewhere.

Feature vector: 20 numeric features, all float32.
"""

from __future__ import annotations
from dataclasses import dataclass, fields, asdict
from typing import Any, Dict, List, Optional
import numpy as np


# ──────────────────────────────────────────────────────────────────────────────
# Feature schema
# ──────────────────────────────────────────────────────────────────────────────

FEATURE_NAMES: List[str] = [
    "skill_count",          # [0]  total skills on resume / quiz  (0–60)
    "tech_skill_count",     # [1]  technical + tool + framework skills  (0–40)
    "soft_skill_count",     # [2]  soft skills  (0–20)
    "experience_years",     # [3]  estimated total years of work experience  (0–20)
    "experience_count",     # [4]  number of distinct roles  (0–10)
    "project_count",        # [5]  number of projects listed  (0–15)
    "cert_count",           # [6]  certifications count  (0–10)
    "education_tier",       # [7]  0=none 1=diploma/12th 2=bachelor 3=master 4=phd
    "has_github",           # [8]  0/1
    "has_linkedin",         # [9]  0/1
    "has_portfolio",        # [10] 0/1
    "readiness_score",      # [11] 0–100  from skill-gap analysis
    "skill_match_pct",      # [12] 0–1  fraction of required skills matched
    "missing_critical",     # [13] count of high-importance (>0.7) skills missing
    "quiz_score",           # [14] 0–100  (0 if no quiz taken)
    "has_quiz",             # [15] 0/1
    "resume_confirmed",     # [16] 0/1  user verified the parsed data
    "career_domain",        # [17] 0=software 1=data 2=product 3=design 4=other
    "summary_words",        # [18] word count of resume summary paragraph (0–100)
    "profile_completeness", # [19] 0–1 composite (github+linkedin+confirmed+quiz+projects)
]

N_FEATURES = len(FEATURE_NAMES)  # 20

# Career domain encoding — used by both Python (training) and TypeScript (inference)
CAREER_DOMAIN_MAP: Dict[str, int] = {
    "software": 0,
    "software engineer": 0,
    "software developer": 0,
    "backend": 0,
    "frontend": 0,
    "full stack": 0,
    "fullstack": 0,
    "mobile": 0,
    "devops": 0,
    "cloud": 0,
    "sre": 0,
    "data": 1,
    "data scientist": 1,
    "data analyst": 1,
    "data engineer": 1,
    "machine learning": 1,
    "ml engineer": 1,
    "ai": 1,
    "analyst": 1,
    "product": 2,
    "product manager": 2,
    "program manager": 2,
    "project manager": 2,
    "business analyst": 2,
    "design": 3,
    "ui": 3,
    "ux": 3,
    "ui/ux": 3,
    "graphic": 3,
}

def encode_career_domain(career: Optional[str]) -> int:
    if not career:
        return 4  # other
    c = career.strip().lower()
    for key, val in CAREER_DOMAIN_MAP.items():
        if key in c:
            return val
    return 4


# ──────────────────────────────────────────────────────────────────────────────
# Feature extraction from a UserContext-shaped dict (mirrors the TypeScript type)
# ──────────────────────────────────────────────────────────────────────────────

def extract_features(ctx: Dict[str, Any], gap: Optional[Dict[str, Any]] = None) -> np.ndarray:
    """
    Build a feature vector from a UserContext dict + optional gap analysis dict.

    ctx shape mirrors lib/user-context.ts UserContext JSON:
      ctx["profile"]["skills"]           → list of {name, category, ...}
      ctx["profile"]["experience"]       → list of {title, company, duration, ...}
      ctx["profile"]["projects"]         → list of {...}
      ctx["profile"]["certifications"]   → list of {...}
      ctx["profile"]["education"]        → list of {degree, ...}
      ctx["profile"]["hasResume"]        → bool
      ctx["profile"]["resumeConfirmed"]  → bool
      ctx["profile"]["links"]            → {github, linkedin, portfolio, ...}  (optional)
      ctx["quizResult"]["score"]         → float | None
      ctx["careerMatch"]["primaryCareer"] → str | None
      ctx["roadmap"]["careerGoal"]       → str | None

    gap shape mirrors GapAnalysis from lib/skill-matcher.ts:
      gap["readinessScore"]              → float 0-100
      gap["matched"]                     → list[str]
      gap["missing"]                     → list[str]
      gap["weights"]                     → dict[str, float]  (importance per skill)
      gap["source"]                      → "resume" | "quiz" | "none"

    Returns: np.ndarray of shape (N_FEATURES,) dtype float32
    """
    profile = ctx.get("profile", {})
    skills: List[Dict] = profile.get("skills", []) or []
    experience: List[Dict] = profile.get("experience", []) or []
    projects: List[Dict] = profile.get("projects", []) or []
    certifications: List[Dict] = profile.get("certifications", []) or []
    education: List[Dict] = profile.get("education", []) or []
    links: Dict = profile.get("links", {}) or {}
    summary: str = profile.get("summary", "") or ""

    # [0] skill_count
    skill_count = float(len(skills))

    # [1] tech_skill_count
    tech_cats = {"technical", "tool", "framework"}
    tech_skill_count = float(sum(
        1 for s in skills
        if str(s.get("category", "")).lower() in tech_cats
    ))

    # [2] soft_skill_count
    soft_skill_count = float(sum(
        1 for s in skills
        if str(s.get("category", "")).lower() == "soft"
    ))

    # [3] experience_years (parse duration strings)
    experience_years = _parse_experience_years(experience)

    # [4] experience_count
    experience_count = float(len(experience))

    # [5] project_count
    project_count = float(len(projects))

    # [6] cert_count
    cert_count = float(len(certifications))

    # [7] education_tier
    education_tier = float(_encode_education_tier(education))

    # [8-10] links
    has_github = float(bool(links.get("github") or
                             any(s.get("name", "").lower() == "github"
                                 for s in skills)))
    has_linkedin = float(bool(links.get("linkedin")))
    has_portfolio = float(bool(links.get("portfolio")))

    # [11-13] gap analysis features
    if gap:
        readiness_score = float(gap.get("readinessScore", 0))
        matched = gap.get("matched", []) or []
        missing = gap.get("missing", []) or []
        weights = gap.get("weights", {}) or {}
        all_skills = len(matched) + len(missing)
        skill_match_pct = len(matched) / max(all_skills, 1)
        # count missing skills with importance > 0.7
        missing_critical = float(sum(
            1 for m in missing
            if float(weights.get(m, 0.5)) > 0.7
        ))
    else:
        # estimate from raw skill count if no gap data
        readiness_score = min(skill_count * 2.5, 100.0)
        skill_match_pct = min(skill_count / 20.0, 1.0)
        missing_critical = max(5.0 - skill_count / 4.0, 0.0)

    # [14-15] quiz
    quiz_result = ctx.get("quizResult") or {}
    quiz_score = float(quiz_result.get("score") or 0)
    has_quiz = float(bool(quiz_result))

    # [16] resume_confirmed
    resume_confirmed = float(bool(profile.get("resumeConfirmed", False)))

    # [17] career_domain
    career = (
        (ctx.get("careerMatch") or {}).get("primaryCareer")
        or (ctx.get("roadmap") or {}).get("careerGoal")
    )
    career_domain = float(encode_career_domain(career))

    # [18] summary_words
    summary_words = float(len(summary.split()) if summary else 0)

    # [19] profile_completeness  (composite 0–1)
    completeness_parts = [
        bool(profile.get("hasResume")),
        bool(profile.get("resumeConfirmed")),
        bool(has_github),
        bool(has_linkedin),
        project_count >= 1,
        skill_count >= 5,
        bool(has_quiz),
    ]
    profile_completeness = sum(completeness_parts) / len(completeness_parts)

    vec = np.array([
        skill_count,
        tech_skill_count,
        soft_skill_count,
        experience_years,
        experience_count,
        project_count,
        cert_count,
        education_tier,
        has_github,
        has_linkedin,
        has_portfolio,
        readiness_score,
        skill_match_pct,
        missing_critical,
        quiz_score,
        has_quiz,
        resume_confirmed,
        career_domain,
        summary_words,
        profile_completeness,
    ], dtype=np.float32)

    assert len(vec) == N_FEATURES, f"Feature vector length mismatch: {len(vec)} != {N_FEATURES}"
    return vec


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _parse_experience_years(experience: List[Dict]) -> float:
    """Estimate total years from experience list."""
    total = 0.0
    for e in experience:
        duration = str(e.get("duration") or "")
        import re
        y = re.search(r"(\d+(?:\.\d+)?)\s*year", duration, re.I)
        m = re.search(r"(\d+)\s*mon", duration, re.I)
        if y:
            total += float(y.group(1))
        elif m:
            total += int(m.group(1)) / 12.0
        else:
            total += 1.0  # at least 1 year per role
    return min(total, 20.0)


_EDUCATION_KEYWORDS = [
    (4, ["phd", "ph.d", "doctorate"]),
    (3, ["master", "m.tech", "m.sc", "mba", "m.e.", "m.e "]),
    (2, ["bachelor", "b.tech", "b.e.", "b.sc", "b.com", "b.a.", "be ", "btech"]),
    (1, ["diploma", "polytechnic", "12th", "hsc", "intermediate", "10+2"]),
]

def _encode_education_tier(education: List[Dict]) -> int:
    """Return highest education tier (0–4)."""
    best = 0
    for edu in education:
        text = (str(edu.get("degree", "")) + " " + str(edu.get("field", ""))).lower()
        for tier, keywords in _EDUCATION_KEYWORDS:
            if any(k in text for k in keywords):
                best = max(best, tier)
                break
    return best


def vector_to_dict(vec: np.ndarray) -> Dict[str, float]:
    """Convert numpy vector → named dict (for debugging / API response)."""
    return {name: float(vec[i]) for i, name in enumerate(FEATURE_NAMES)}
