# Sensei.AI — Placement Outcome Predictor

XGBoost model that predicts a user's probability of getting an interview and
job offer, based on their resume features and career readiness score.

---

## Quick Start

```bash
# 1. Install ML dependencies (separate from the LLM server deps)
pip install -r ml/requirements.txt

# 2. Generate synthetic bootstrap training data
python ml/generate_synthetic.py
# → writes ml/data/synthetic_train.csv (1600 rows)
#           ml/data/synthetic_val.csv   (400 rows)

# 3. Train the models
python ml/train.py
# → writes ml/models/interview_model.joblib
#           ml/models/offer_model.joblib
#           ml/models/model_meta.json

# 4. Start the prediction server (separate from 4_serve.py)
python 5_predict.py
# → http://localhost:8002

# 5. Start the Next.js app (in a separate terminal)
npm run dev
```

The dashboard will now show a **Placement Score** card with interview & offer
likelihood percentages. If `5_predict.py` is not running, the card falls back
to a rule-based estimate.

---

## Retraining with Real Data

Once enough users have submitted 30/60/90-day outcome surveys (`ResumeOutcome`
table), pull real data and retrain:

```bash
# Export real outcomes from Supabase (requires psycopg2-binary)
pip install psycopg2-binary
python ml/export_real.py
# → ml/data/real_train.csv
#   ml/data/real_val.csv

# Retrain combining synthetic + real (real data is 3× weighted)
python ml/train.py --use-real
```

**Recommended threshold:** Retrain when you have 100+ real outcome rows.

---

## Feature Vector (20 features)

| # | Name | Description |
|---|------|-------------|
| 0 | skill_count | Total skills on resume/quiz |
| 1 | tech_skill_count | Technical + tool + framework skills |
| 2 | soft_skill_count | Soft skills |
| 3 | experience_years | Estimated total years of work |
| 4 | experience_count | Number of distinct roles |
| 5 | project_count | Projects listed |
| 6 | cert_count | Certifications |
| 7 | education_tier | 0=none 1=diploma 2=bachelor 3=master 4=phd |
| 8 | has_github | 0/1 |
| 9 | has_linkedin | 0/1 |
| 10 | has_portfolio | 0/1 |
| 11 | readiness_score | Career readiness score 0–100 |
| 12 | skill_match_pct | Fraction of required skills matched |
| 13 | missing_critical | Count of high-importance missing skills |
| 14 | quiz_score | Quiz compatibility score 0–100 |
| 15 | has_quiz | 0/1 |
| 16 | resume_confirmed | User verified parsed data 0/1 |
| 17 | career_domain | 0=software 1=data 2=product 3=design 4=other |
| 18 | summary_words | Word count of resume summary |
| 19 | profile_completeness | Composite 0–1 |

---

## Architecture

```
User submits resume / takes quiz
        ↓
Next.js  GET /api/placement-score
        ↓
getUserContext() + analyzeGap()   ← lib/user-context.ts, lib/skill-matcher.ts
        ↓
buildFeatureVector()              ← mirrors ml/features.py exactly
        ↓
POST http://localhost:8002/v1/placement-predict  (5_predict.py)
        ↓ (fallback if offline)
rule-based estimate from readiness_score + skill_match_pct
        ↓
Cache in ai_recommendations (6h TTL)
        ↓
PlacementScoreCard  /  PlacementBadge on resume page
```

---

## Files

```
ml/
├── features.py            ← Feature schema (single source of truth)
├── generate_synthetic.py  ← Bootstrap training data generator
├── train.py               ← XGBoost training + evaluation
├── export_real.py         ← Pull real outcomes from Supabase for retraining
├── requirements.txt       ← Python deps (xgboost, scikit-learn, etc.)
├── data/                  ← Generated CSVs (git-ignored)
└── models/                ← Saved .joblib models (git-ignored)

5_predict.py               ← FastAPI prediction server (port 8002)

app/api/placement-score/route.ts     ← Next.js API route
components/features/PlacementScoreCard.tsx  ← Dashboard card + resume badge
```
