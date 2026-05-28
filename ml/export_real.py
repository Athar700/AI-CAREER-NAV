"""
ml/export_real.py
=================
Export real ResumeOutcome data from Supabase/Postgres into
ml/data/real_train.csv and ml/data/real_val.csv for retraining.

Run this once enough outcomes have been collected (recommended: 100+ rows).
Then retrain with:
    python ml/train.py --use-real

Requirements:
    pip install psycopg2-binary python-dotenv

Usage:
    # From the project root (so .env.local is found):
    python ml/export_real.py
"""

import os
import sys
import json
import random
from pathlib import Path

import numpy as np
import pandas as pd

# Add ml/ to path
sys.path.insert(0, str(Path(__file__).parent))
from features import FEATURE_NAMES, extract_features, encode_career_domain  # noqa: E402

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SEED = 42
random.seed(SEED)


def load_env() -> str:
    """Load DATABASE_URL from .env.local in project root."""
    env_path = Path(__file__).parent.parent / ".env.local"
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            line = line.strip()
            if line.startswith("DIRECT_URL="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
            if line.startswith("DATABASE_URL="):
                db_url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return os.environ.get("DIRECT_URL") or os.environ.get("DATABASE_URL") or ""


def fetch_outcomes(db_url: str) -> pd.DataFrame:
    """
    Join resume_profiles + resume_outcomes + quiz_results + career_roadmaps
    and build a flat feature row + labels for each outcome record.
    """
    try:
        import psycopg2
    except ImportError:
        print("ERROR: psycopg2 not installed. Run: pip install psycopg2-binary")
        sys.exit(1)

    conn = psycopg2.connect(db_url)
    cur  = conn.cursor()

    # Pull all outcome rows with related profile data
    cur.execute("""
        SELECT
            ro.id            AS outcome_id,
            ro.got_interview,
            ro.got_offer,
            ro.checkpoint,
            rp.skills        AS resume_skills,
            rp.experience    AS resume_experience,
            rp.projects      AS resume_projects,
            rp.certifications AS resume_certs,
            rp.education     AS resume_education,
            rp.summary       AS resume_summary,
            rp.links         AS resume_links,
            rp.user_confirmed AS resume_confirmed,
            -- latest quiz for user
            (SELECT qr.score FROM quiz_results qr
             WHERE qr.user_id = ro.user_id
             ORDER BY qr.completed_at DESC LIMIT 1)  AS quiz_score,
            (SELECT COUNT(*) > 0 FROM quiz_results qr
             WHERE qr.user_id = ro.user_id)          AS has_quiz,
            -- active roadmap
            (SELECT cr.career_goal FROM career_roadmaps cr
             WHERE cr.user_id = ro.user_id AND cr.is_active = true
             ORDER BY cr.updated_at DESC LIMIT 1)    AS career_goal
        FROM resume_outcomes ro
        JOIN resume_profiles rp ON rp.id = ro.resume_profile_id
        WHERE ro.got_interview IS NOT NULL
    """)

    cols = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    cur.close()
    conn.close()

    if not rows:
        print("No outcome rows found yet. Skipping export.")
        return pd.DataFrame()

    df_raw = pd.DataFrame(rows, columns=cols)
    print(f"  Fetched {len(df_raw)} outcome rows from DB")

    records = []
    for _, row in df_raw.iterrows():
        def parse_json(v):
            if v is None:
                return []
            if isinstance(v, (list, dict)):
                return v
            try:
                return json.loads(v)
            except Exception:
                return []

        # Build a minimal UserContext-shaped dict
        ctx = {
            "profile": {
                "skills":        parse_json(row.get("resume_skills")),
                "experience":    parse_json(row.get("resume_experience")),
                "projects":      parse_json(row.get("resume_projects")),
                "certifications": parse_json(row.get("resume_certs")),
                "education":     parse_json(row.get("resume_education")),
                "summary":       row.get("resume_summary") or "",
                "links":         parse_json(row.get("resume_links")) if isinstance(
                                    parse_json(row.get("resume_links")), dict) else {},
                "hasResume":     True,
                "resumeConfirmed": bool(row.get("resume_confirmed")),
            },
            "quizResult": {"score": float(row["quiz_score"])} if row.get("quiz_score") else None,
            "careerMatch": None,
            "roadmap": {"careerGoal": row.get("career_goal")} if row.get("career_goal") else None,
        }

        vec = extract_features(ctx, gap=None)
        rec = dict(zip(FEATURE_NAMES, vec.tolist()))
        rec["got_interview"] = int(bool(row["got_interview"]))
        rec["got_offer"]     = int(bool(row.get("got_offer")))
        records.append(rec)

    return pd.DataFrame(records)


def main():
    print("=" * 55)
    print("  Sensei.AI — Export Real Outcomes for Retraining")
    print("=" * 55)

    db_url = load_env()
    if not db_url:
        print("ERROR: No DATABASE_URL / DIRECT_URL found in .env.local or environment.")
        sys.exit(1)

    print(f"  Connecting to DB …")
    df = fetch_outcomes(db_url)

    if df.empty:
        print("Nothing to export.")
        return

    # 80/20 train/val split, stratified by got_interview
    from sklearn.model_selection import train_test_split
    train, val = train_test_split(
        df, test_size=0.2, stratify=df["got_interview"], random_state=SEED
    )

    train.to_csv(DATA_DIR / "real_train.csv", index=False)
    val.to_csv(DATA_DIR / "real_val.csv",     index=False)

    print(f"\n  Exported {len(train)} train + {len(val)} val rows")
    print(f"  Interview rate: {df['got_interview'].mean():.1%}")
    print(f"  Offer rate    : {df['got_offer'].mean():.1%}")
    print(f"\n  Now retrain: python ml/train.py --use-real")


if __name__ == "__main__":
    main()
