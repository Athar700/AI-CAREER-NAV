"""
5_predict.py
============
Sensei.AI — Placement Outcome Prediction Server

Lightweight FastAPI server that loads the trained XGBoost models and serves
placement probability predictions.  Starts in < 1 second (no GPU needed).

Run:
    python 5_predict.py

Exposes:
    POST  /v1/placement-predict   ← main endpoint (called by Next.js)
    GET   /health                 ← status check
    GET   /v1/feature-names       ← feature schema for debugging

The Next.js route app/api/placement-score/route.ts calls this server.
If the server is NOT running, the Next.js route falls back to a rule-based
score so the UI always shows something.
"""

import sys
import json
import os
from pathlib import Path

import numpy as np
import joblib
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

# ── Paths ─────────────────────────────────────────────────────────────────────
ROOT      = Path(__file__).parent
ML_DIR    = ROOT / "ml"
MODEL_DIR = ML_DIR / "models"

INTERVIEW_MODEL_PATH = MODEL_DIR / "interview_model.joblib"
OFFER_MODEL_PATH     = MODEL_DIR / "offer_model.joblib"
META_PATH            = MODEL_DIR / "model_meta.json"

PORT = 8002  # different from 4_serve.py (8001)

# Add ml/ to sys.path so features.py can be imported
sys.path.insert(0, str(ML_DIR))
from features import FEATURE_NAMES, N_FEATURES, extract_features, vector_to_dict  # noqa: E402


# ── Model loading ─────────────────────────────────────────────────────────────
print("=" * 55)
print("  Sensei.AI — Placement Prediction Server")
print("=" * 55)

if not INTERVIEW_MODEL_PATH.exists() or not OFFER_MODEL_PATH.exists():
    print(f"\nERROR: Trained models not found in {MODEL_DIR}/")
    print("Run the training pipeline first:")
    print("  python ml/generate_synthetic.py")
    print("  python ml/train.py")
    sys.exit(1)

print(f"Loading interview model … ", end="", flush=True)
INTERVIEW_MODEL = joblib.load(INTERVIEW_MODEL_PATH)
print("OK")

print(f"Loading offer model …     ", end="", flush=True)
OFFER_MODEL = joblib.load(OFFER_MODEL_PATH)
print("OK")

MODEL_META: Dict[str, Any] = {}
if META_PATH.exists():
    with open(META_PATH) as f:
        MODEL_META = json.load(f)
    print(f"Model trained at: {MODEL_META.get('trained_at', 'unknown')}")
    print(f"Training rows   : {MODEL_META.get('n_train', '?')}")

print(f"\nPrediction server ready on http://0.0.0.0:{PORT}")
print(f"Health: http://localhost:{PORT}/health\n")


# ── FastAPI ───────────────────────────────────────────────────────────────────
app = FastAPI(title="Sensei Placement Predictor", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)


# ── Request / Response schemas ────────────────────────────────────────────────

class GapData(BaseModel):
    readinessScore: float = 0.0
    matched: List[str] = []
    missing: List[str] = []
    weights: Dict[str, float] = {}
    source: str = "none"


class PredictRequest(BaseModel):
    """
    Mirrors the UserContext shape (TypeScript lib/user-context.ts).
    All fields are optional — we degrade gracefully on missing data.
    """
    # Feature vector can be provided directly (fast path) OR we build it from ctx
    feature_vector: Optional[List[float]] = Field(
        default=None,
        description="Pre-built feature vector (20 floats). If provided, ctx is ignored."
    )

    # UserContext-shaped payload (Next.js builds and sends this)
    profile: Optional[Dict[str, Any]] = None
    quizResult: Optional[Dict[str, Any]] = None
    careerMatch: Optional[Dict[str, Any]] = None
    roadmap: Optional[Dict[str, Any]] = None

    # Optional gap analysis (richer features)
    gap: Optional[GapData] = None


class FactorDetail(BaseModel):
    feature: str
    value: float
    impact: str   # "positive" | "negative" | "neutral"
    label: str    # human-readable description


class PredictResponse(BaseModel):
    p_interview: float          # 0-1 probability of getting an interview
    p_offer: float              # 0-1 probability of getting an offer
    interview_pct: int          # rounded % for display
    offer_pct: int
    confidence: str             # "high" | "medium" | "low"
    top_factors: List[FactorDetail]
    bottom_factors: List[FactorDetail]
    model_version: str
    feature_vector: List[float] # echo back for debugging


# ── Inference helpers ─────────────────────────────────────────────────────────

def build_vector(req: PredictRequest) -> np.ndarray:
    """Build feature vector from request, using pre-built if provided."""
    if req.feature_vector is not None and len(req.feature_vector) == N_FEATURES:
        return np.array(req.feature_vector, dtype=np.float32)

    # Build from context
    ctx: Dict[str, Any] = {}
    if req.profile is not None:
        ctx["profile"] = req.profile
    if req.quizResult is not None:
        ctx["quizResult"] = req.quizResult
    if req.careerMatch is not None:
        ctx["careerMatch"] = req.careerMatch
    if req.roadmap is not None:
        ctx["roadmap"] = req.roadmap

    gap_dict = req.gap.model_dump() if req.gap else None
    return extract_features(ctx, gap=gap_dict)


def explain_prediction(vec: np.ndarray, p_interview: float) -> tuple[List[FactorDetail], List[FactorDetail]]:
    """
    Build human-readable factor explanations using simple sensitivity analysis.
    Returns (top_positive_factors, top_negative_factors).
    """
    feature_map = vector_to_dict(vec)

    # Heuristic explanation rules (mirrors domain knowledge in generate_synthetic.py)
    explanations: List[FactorDetail] = []

    def add(feature: str, impact: str, label: str):
        explanations.append(FactorDetail(
            feature=feature,
            value=round(feature_map.get(feature, 0.0), 3),
            impact=impact,
            label=label,
        ))

    # Readiness score
    rs = feature_map["readiness_score"]
    if rs >= 70:
        add("readiness_score", "positive", f"Strong career readiness ({int(rs)}/100)")
    elif rs >= 45:
        add("readiness_score", "neutral", f"Moderate career readiness ({int(rs)}/100)")
    else:
        add("readiness_score", "negative", f"Low career readiness ({int(rs)}/100) — close your skill gaps")

    # Skill match
    smp = feature_map["skill_match_pct"]
    if smp >= 0.65:
        add("skill_match_pct", "positive", f"Skills match {int(smp*100)}% of role requirements")
    elif smp >= 0.40:
        add("skill_match_pct", "neutral", f"Skills match {int(smp*100)}% of requirements — build more")
    else:
        add("skill_match_pct", "negative", f"Only {int(smp*100)}% skill match — focus on missing skills")

    # Projects
    pc = feature_map["project_count"]
    if pc >= 3:
        add("project_count", "positive", f"{int(pc)} projects demonstrate practical experience")
    elif pc >= 1:
        add("project_count", "neutral", f"{int(pc)} project(s) listed — add more to stand out")
    else:
        add("project_count", "negative", "No projects listed — critical for technical roles")

    # GitHub
    if feature_map["has_github"] >= 0.5:
        add("has_github", "positive", "GitHub profile linked — strong signal for tech roles")
    elif feature_map["career_domain"] in (0.0, 1.0):
        add("has_github", "negative", "No GitHub profile — add one to boost tech hiring chances")

    # Missing critical skills
    mc = feature_map["missing_critical"]
    if mc == 0:
        add("missing_critical", "positive", "You have all the critical skills for this role")
    elif mc <= 2:
        add("missing_critical", "neutral", f"{int(mc)} critical skill(s) to acquire for role fit")
    else:
        add("missing_critical", "negative", f"{int(mc)} high-importance skills missing — use your roadmap")

    # Experience
    ey = feature_map["experience_years"]
    if ey >= 3:
        add("experience_years", "positive", f"{ey:.1f} years of relevant experience")
    elif ey >= 1:
        add("experience_years", "neutral", f"{ey:.1f} year(s) of experience — build more")
    else:
        add("experience_years", "negative", "No work experience yet — internships and projects matter most")

    # Quiz
    if feature_map["has_quiz"] >= 0.5 and feature_map["quiz_score"] >= 70:
        add("quiz_score", "positive", f"Quiz score {int(feature_map['quiz_score'])}% shows strong career alignment")
    elif feature_map["has_quiz"] < 0.5:
        add("has_quiz", "neutral", "Take the adaptive quiz to improve your profile score")

    # Certs
    if feature_map["cert_count"] >= 2:
        add("cert_count", "positive", f"{int(feature_map['cert_count'])} certifications validate your skills")

    positives = [f for f in explanations if f.impact == "positive"]
    negatives = [f for f in explanations if f.impact == "negative"]
    return positives[:3], negatives[:3]


def confidence_level(p: float, n_train: int) -> str:
    """Derive confidence label from probability and training data size."""
    if n_train < 200:
        return "low"   # not enough real data yet
    if 0.35 <= p <= 0.65:
        return "medium"   # model is uncertain
    return "high"


# ── Routes ────────────────────────────────────────────────────────────────────

@app.post("/v1/placement-predict", response_model=PredictResponse)
async def placement_predict(req: PredictRequest):
    try:
        vec = build_vector(req)

        p_iv = float(INTERVIEW_MODEL.predict_proba(vec.reshape(1, -1))[0, 1])
        p_of = float(OFFER_MODEL.predict_proba(vec.reshape(1, -1))[0, 1])

        # Offer can't be higher than interview probability
        p_of = min(p_of, p_iv * 0.85)

        n_train = MODEL_META.get("n_train", 0)
        top_fac, bot_fac = explain_prediction(vec, p_iv)

        return PredictResponse(
            p_interview=round(p_iv, 4),
            p_offer=round(p_of, 4),
            interview_pct=round(p_iv * 100),
            offer_pct=round(p_of * 100),
            confidence=confidence_level(p_iv, n_train),
            top_factors=top_fac,
            bottom_factors=bot_fac,
            model_version=MODEL_META.get("version", "1.0.0"),
            feature_vector=vec.tolist(),
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "sensei-placement-predictor",
        "models": {
            "interview": INTERVIEW_MODEL_PATH.name,
            "offer": OFFER_MODEL_PATH.name,
        },
        "trained_at": MODEL_META.get("trained_at"),
        "n_train": MODEL_META.get("n_train"),
        "version": MODEL_META.get("version", "1.0.0"),
    }


@app.get("/v1/feature-names")
async def feature_names():
    return {"features": FEATURE_NAMES, "n_features": N_FEATURES}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
