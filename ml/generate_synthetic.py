"""
ml/generate_synthetic.py
========================
Generate synthetic training data to bootstrap the placement predictor
before enough real ResumeOutcome rows accumulate.

Strategy:
  - Profiles are sampled from realistic distributions per archetype
  - Outcome labels are generated via a domain-knowledge formula
    (not random) so the model learns real signal from day one
  - Once real outcomes arrive (100+ rows), run export_real.py and
    retrain — the synthetic data is automatically superseded

Run:
    python ml/generate_synthetic.py
    → writes ml/data/synthetic_train.csv  (1600 rows)
           ml/data/synthetic_val.csv     (400 rows)
"""

import os
import random
import numpy as np
import pandas as pd
from pathlib import Path

# Ensure ml/data/ exists
DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SEED = 42
rng = np.random.default_rng(SEED)
random.seed(SEED)

N_TRAIN = 1600
N_VAL   = 400
N_TOTAL = N_TRAIN + N_VAL


# ──────────────────────────────────────────────────────────────────────────────
# Archetype distributions  (realistic Indian job market patterns)
# ──────────────────────────────────────────────────────────────────────────────

ARCHETYPES = [
    # (name, weight, feature_ranges)
    # weight = fraction of population
    ("strong_tech",   0.15, dict(
        skill_count=(20, 40), tech_skill_count=(15, 30), soft_skill_count=(3, 8),
        experience_years=(2, 6), experience_count=(2, 4), project_count=(4, 10),
        cert_count=(2, 5), education_tier=(2, 3), has_github=0.90, has_linkedin=0.85,
        has_portfolio=0.50, readiness_score=(70, 95), skill_match_pct=(0.65, 0.95),
        missing_critical=(0, 2), quiz_score=(70, 95), has_quiz=0.80,
        resume_confirmed=0.95, career_domain=(0, 1), summary_words=(30, 70),
        profile_completeness=(0.75, 1.0),
    )),
    ("solid_mid",     0.25, dict(
        skill_count=(12, 25), tech_skill_count=(8, 18), soft_skill_count=(2, 6),
        experience_years=(1, 4), experience_count=(1, 3), project_count=(2, 6),
        cert_count=(1, 3), education_tier=(2, 3), has_github=0.65, has_linkedin=0.70,
        has_portfolio=0.30, readiness_score=(50, 75), skill_match_pct=(0.45, 0.70),
        missing_critical=(2, 5), quiz_score=(55, 80), has_quiz=0.65,
        resume_confirmed=0.80, career_domain=(0, 4), summary_words=(15, 50),
        profile_completeness=(0.50, 0.80),
    )),
    ("fresh_grad",    0.25, dict(
        skill_count=(6, 16), tech_skill_count=(4, 12), soft_skill_count=(1, 4),
        experience_years=(0, 1), experience_count=(0, 2), project_count=(2, 5),
        cert_count=(0, 2), education_tier=(2, 2), has_github=0.55, has_linkedin=0.60,
        has_portfolio=0.20, readiness_score=(30, 60), skill_match_pct=(0.25, 0.55),
        missing_critical=(3, 7), quiz_score=(40, 70), has_quiz=0.60,
        resume_confirmed=0.70, career_domain=(0, 4), summary_words=(5, 30),
        profile_completeness=(0.35, 0.65),
    )),
    ("career_switch", 0.15, dict(
        skill_count=(8, 20), tech_skill_count=(4, 14), soft_skill_count=(3, 8),
        experience_years=(3, 10), experience_count=(2, 5), project_count=(1, 4),
        cert_count=(1, 4), education_tier=(2, 3), has_github=0.45, has_linkedin=0.75,
        has_portfolio=0.20, readiness_score=(35, 65), skill_match_pct=(0.30, 0.60),
        missing_critical=(3, 8), quiz_score=(45, 70), has_quiz=0.70,
        resume_confirmed=0.75, career_domain=(0, 4), summary_words=(20, 60),
        profile_completeness=(0.45, 0.70),
    )),
    ("weak_profile",  0.20, dict(
        skill_count=(2, 10), tech_skill_count=(1, 6), soft_skill_count=(0, 3),
        experience_years=(0, 2), experience_count=(0, 2), project_count=(0, 2),
        cert_count=(0, 1), education_tier=(0, 2), has_github=0.20, has_linkedin=0.35,
        has_portfolio=0.05, readiness_score=(5, 35), skill_match_pct=(0.05, 0.30),
        missing_critical=(5, 10), quiz_score=(20, 50), has_quiz=0.40,
        resume_confirmed=0.40, career_domain=(0, 4), summary_words=(0, 15),
        profile_completeness=(0.10, 0.40),
    )),
]


def _sample_feature(spec, key: str) -> float:
    v = spec[key]
    if isinstance(v, tuple):
        lo, hi = v
        if isinstance(lo, float) or isinstance(hi, float):
            return float(rng.uniform(lo, hi))
        return float(rng.integers(lo, hi + 1))
    elif isinstance(v, float):
        # probability → Bernoulli
        return float(rng.random() < v)
    return float(v)


def sample_profile(archetype_spec: dict) -> dict:
    s = archetype_spec
    row = {}
    for key in [
        "skill_count", "tech_skill_count", "soft_skill_count",
        "experience_years", "experience_count", "project_count",
        "cert_count", "education_tier", "has_github", "has_linkedin",
        "has_portfolio", "readiness_score", "skill_match_pct",
        "missing_critical", "quiz_score", "has_quiz", "resume_confirmed",
        "summary_words", "profile_completeness",
    ]:
        row[key] = _sample_feature(s, key)

    # career_domain: sample uniformly from range
    cd_lo, cd_hi = s["career_domain"]
    row["career_domain"] = float(rng.integers(cd_lo, cd_hi + 1))

    # clamp tech/soft <= skill_count
    row["tech_skill_count"] = min(row["tech_skill_count"], row["skill_count"])
    row["soft_skill_count"] = min(row["soft_skill_count"], row["skill_count"] - row["tech_skill_count"])

    return row


# ──────────────────────────────────────────────────────────────────────────────
# Outcome generation (domain-knowledge formula, NOT pure random)
# ──────────────────────────────────────────────────────────────────────────────

def compute_interview_prob(row: dict) -> float:
    """
    Compute P(got_interview) from features using domain knowledge.
    Calibrated so base rates match India market (entry ~30%, mid ~55%, senior ~70%).
    """
    p = 0.0

    # Readiness score is the strongest signal (0-100 → 0-0.55)
    p += row["readiness_score"] / 100.0 * 0.55

    # Skill match quality adds up to 0.15
    p += row["skill_match_pct"] * 0.15

    # Projects boost for tech domain
    project_bonus = min(row["project_count"] / 5.0, 1.0) * 0.08
    if row["career_domain"] == 0:  # software
        project_bonus *= 1.3
    p += project_bonus

    # GitHub is a strong signal for tech/data roles
    if row["has_github"] and row["career_domain"] in (0, 1):
        p += 0.06

    # Profile completeness
    p += row["profile_completeness"] * 0.05

    # Quiz taken
    if row["has_quiz"]:
        p += (row["quiz_score"] / 100.0) * 0.04

    # Resume confirmed
    if row["resume_confirmed"]:
        p += 0.03

    # Education tier bonus (diminishing returns)
    edu_bonus = {0: 0.0, 1: 0.01, 2: 0.04, 3: 0.07, 4: 0.09}
    p += edu_bonus.get(int(row["education_tier"]), 0.0)

    # Missing critical skills penalty
    p -= min(row["missing_critical"] * 0.03, 0.15)

    # Certifications slight boost
    p += min(row["cert_count"] * 0.01, 0.04)

    return float(np.clip(p, 0.02, 0.97))


def compute_offer_prob(row: dict, p_interview: float) -> float:
    """
    Compute P(got_offer | got_interview). About 35-55% of interviews convert.
    Offer requires higher skill depth + experience.
    """
    if p_interview < 0.1:
        return 0.05  # very unlikely to get offer without interview

    p = p_interview * 0.50  # conditional baseline

    # Experience depth
    exp_factor = min(row["experience_years"] / 5.0, 1.0)
    p += exp_factor * 0.12

    # Strong skill match
    if row["skill_match_pct"] > 0.70:
        p += 0.08

    # Projects with depth
    if row["project_count"] >= 3:
        p += 0.05

    # Profile + portfolio
    if row["has_portfolio"]:
        p += 0.04

    # LinkedIn (soft signal for communication / professionalism)
    if row["has_linkedin"]:
        p += 0.03

    return float(np.clip(p, 0.02, 0.95))


# ──────────────────────────────────────────────────────────────────────────────
# Generate dataset
# ──────────────────────────────────────────────────────────────────────────────

from features import FEATURE_NAMES  # noqa: E402

def generate_dataset(n: int) -> pd.DataFrame:
    rows = []
    archetype_names  = [a[0] for a in ARCHETYPES]
    archetype_weights = np.array([a[1] for a in ARCHETYPES])
    archetype_weights /= archetype_weights.sum()
    archetype_specs  = [a[2] for a in ARCHETYPES]

    for _ in range(n):
        idx = rng.choice(len(ARCHETYPES), p=archetype_weights)
        row = sample_profile(archetype_specs[idx])
        row["archetype"] = archetype_names[idx]

        p_iv = compute_interview_prob(row)
        p_of = compute_offer_prob(row, p_iv)

        row["got_interview"] = int(rng.random() < p_iv)
        row["got_offer"]     = int(rng.random() < p_of) if row["got_interview"] else 0

        rows.append(row)

    df = pd.DataFrame(rows)

    # Ensure feature column order matches FEATURE_NAMES
    feature_cols = FEATURE_NAMES + ["archetype", "got_interview", "got_offer"]
    for col in FEATURE_NAMES:
        if col not in df.columns:
            df[col] = 0.0
    return df[feature_cols]


if __name__ == "__main__":
    print("Generating synthetic placement data …")
    full = generate_dataset(N_TOTAL)
    train = full.iloc[:N_TRAIN]
    val   = full.iloc[N_TRAIN:]

    train_path = DATA_DIR / "synthetic_train.csv"
    val_path   = DATA_DIR / "synthetic_val.csv"
    train.to_csv(train_path, index=False)
    val.to_csv(val_path, index=False)

    print(f"\nGenerated {N_TRAIN} train + {N_VAL} val rows")
    print(f"  Train: {train_path}")
    print(f"  Val  : {val_path}")

    iv_rate  = full["got_interview"].mean()
    off_rate = full["got_offer"].mean()
    print(f"\nBase rates: interview={iv_rate:.1%}  offer={off_rate:.1%}")
    print("\nArchetype distribution:")
    print(full["archetype"].value_counts().to_string())
