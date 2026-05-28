"""
ml/train.py
===========
Train the Resume → Placement Outcome Predictor using XGBoost.

Trains TWO binary classifiers:
  1. interview_model  → P(got_interview)
  2. offer_model      → P(got_offer)   [trained on interview=1 rows only]

Both models are calibrated with isotonic regression so the output
probabilities are well-calibrated, not just raw XGBoost scores.

Usage:
    # 1. Generate synthetic data first (one time):
    python ml/generate_synthetic.py

    # 2. Train:
    python ml/train.py

    # 3. (Optional) Merge real outcomes and retrain:
    python ml/export_real.py        # exports from Supabase to ml/data/real_*.csv
    python ml/train.py --use-real   # combines synthetic + real data

Output:
    ml/models/interview_model.joblib
    ml/models/offer_model.joblib
    ml/models/model_meta.json        (feature names, thresholds, training info)
"""

import os
import sys
import json
import argparse
import warnings
from pathlib import Path
from datetime import datetime

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import (
    roc_auc_score, average_precision_score,
    brier_score_loss, classification_report
)
from sklearn.model_selection import StratifiedKFold
import xgboost as xgb
import joblib

# Add ml/ to path so we can import features.py
sys.path.insert(0, str(Path(__file__).parent))
from features import FEATURE_NAMES, N_FEATURES  # noqa: E402

warnings.filterwarnings("ignore", category=UserWarning)

# ── Paths ─────────────────────────────────────────────────────────────────────
ML_DIR   = Path(__file__).parent
DATA_DIR = ML_DIR / "data"
MODEL_DIR = ML_DIR / "models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

SYNTHETIC_TRAIN = DATA_DIR / "synthetic_train.csv"
SYNTHETIC_VAL   = DATA_DIR / "synthetic_val.csv"
REAL_TRAIN      = DATA_DIR / "real_train.csv"
REAL_VAL        = DATA_DIR / "real_val.csv"

INTERVIEW_MODEL_PATH = MODEL_DIR / "interview_model.joblib"
OFFER_MODEL_PATH     = MODEL_DIR / "offer_model.joblib"
META_PATH            = MODEL_DIR / "model_meta.json"


# ── XGBoost hyperparameters (tuned for small datasets ~2000 rows) ─────────────
XGB_PARAMS = dict(
    n_estimators=300,
    max_depth=4,
    learning_rate=0.05,
    subsample=0.8,
    colsample_bytree=0.8,
    min_child_weight=5,
    gamma=0.1,
    reg_alpha=0.1,
    reg_lambda=1.0,
    objective="binary:logistic",
    eval_metric="auc",
    use_label_encoder=False,
    random_state=42,
    n_jobs=-1,
)


# ──────────────────────────────────────────────────────────────────────────────
# Load data
# ──────────────────────────────────────────────────────────────────────────────

def load_data(use_real: bool) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (train_df, val_df) containing features + labels."""

    def read(path: Path) -> pd.DataFrame:
        df = pd.read_csv(path)
        # Keep only feature columns + labels
        keep = FEATURE_NAMES + ["got_interview", "got_offer"]
        return df[[c for c in keep if c in df.columns]]

    train = read(SYNTHETIC_TRAIN)
    val   = read(SYNTHETIC_VAL)

    if use_real:
        if REAL_TRAIN.exists() and REAL_VAL.exists():
            real_train = read(REAL_TRAIN)
            real_val   = read(REAL_VAL)
            # Real data up-weighted 3× vs synthetic
            real_train["_weight"] = 3.0
            train["_weight"]      = 1.0
            real_val["_weight"]   = 3.0
            val["_weight"]        = 1.0
            train = pd.concat([train, real_train], ignore_index=True)
            val   = pd.concat([val, real_val],   ignore_index=True)
            print(f"  Combined: {len(train)} train rows ({len(real_train)} real), "
                  f"{len(val)} val rows ({len(real_val)} real)")
        else:
            print("  WARNING: --use-real specified but ml/data/real_*.csv not found. "
                  "Run ml/export_real.py first. Falling back to synthetic only.")

    return train, val


# ──────────────────────────────────────────────────────────────────────────────
# Training helpers
# ──────────────────────────────────────────────────────────────────────────────

def get_X_y(df: pd.DataFrame, target: str) -> tuple[np.ndarray, np.ndarray, np.ndarray | None]:
    """Return (X, y, sample_weight)."""
    # Fill any missing features with 0
    for col in FEATURE_NAMES:
        if col not in df.columns:
            df[col] = 0.0

    X = df[FEATURE_NAMES].values.astype(np.float32)
    y = df[target].values.astype(np.int32)

    weights = df["_weight"].values.astype(np.float32) if "_weight" in df.columns else None
    return X, y, weights


def train_classifier(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
    sample_weight: np.ndarray | None,
    label: str,
) -> CalibratedClassifierCV:
    """Train XGBoost + calibrate probabilities with isotonic regression."""
    print(f"\n-- Training {label} ------------------------------------------")
    print(f"   Train: {len(y_train)} rows  (positive rate: {y_train.mean():.1%})")
    print(f"   Val  : {len(y_val)} rows  (positive rate: {y_val.mean():.1%})")

    base_clf = xgb.XGBClassifier(**XGB_PARAMS)

    # Calibrate using cross-validation on training data
    calibrated = CalibratedClassifierCV(base_clf, method="isotonic", cv=5)
    fit_kw = {}
    if sample_weight is not None:
        fit_kw["sample_weight"] = sample_weight

    calibrated.fit(X_train, y_train, **fit_kw)

    # Evaluate on validation set
    proba = calibrated.predict_proba(X_val)[:, 1]
    auc   = roc_auc_score(y_val, proba)
    ap    = average_precision_score(y_val, proba)
    brier = brier_score_loss(y_val, proba)

    preds = (proba >= 0.5).astype(int)
    print(f"\n   Validation metrics:")
    print(f"     ROC-AUC : {auc:.4f}")
    print(f"     Avg Prec: {ap:.4f}")
    print(f"     Brier   : {brier:.4f}  (lower = better calibration)")
    print(f"\n   Classification report (threshold=0.5):")
    print(classification_report(y_val, preds, target_names=["no", "yes"], digits=3))

    return calibrated


def feature_importance_report(model: CalibratedClassifierCV, top_n: int = 10) -> dict:
    """Extract feature importances from the base XGBoost estimator."""
    # sklearn >=1.2: CalibratedClassifierCV.calibrated_classifiers_ (list of _CalibratedClassifier)
    # each has .estimator (the fitted base clf)
    importances = np.zeros(N_FEATURES)
    count = 0
    cal_clfs = getattr(model, "calibrated_classifiers_", None) or getattr(model, "estimators_", [])
    for cal in cal_clfs:
        base = getattr(cal, "estimator", None) or getattr(cal, "base_estimator", None)
        if base is None:
            base = cal
        if hasattr(base, "feature_importances_"):
            importances += base.feature_importances_
            count += 1
    if count > 0:
        importances /= count

    ranked = sorted(
        [(FEATURE_NAMES[i], float(importances[i])) for i in range(N_FEATURES)],
        key=lambda x: x[1],
        reverse=True,
    )
    print(f"\n   Top {top_n} features:")
    for name, imp in ranked[:top_n]:
        bar = "█" * int(imp * 40)
        print(f"     {name:<25} {imp:.4f}  {bar}")

    return dict(ranked)


# ──────────────────────────────────────────────────────────────────────────────
# Main
# ──────────────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Train placement predictor")
    parser.add_argument("--use-real", action="store_true",
                        help="Include real ResumeOutcome data from ml/data/real_*.csv")
    args = parser.parse_args()

    print("=" * 60)
    print("  Sensei.AI — Placement Outcome Predictor Training")
    print("=" * 60)

    if not SYNTHETIC_TRAIN.exists():
        print("Synthetic data not found. Generating now …")
        import generate_synthetic  # noqa: F401 — side effect: writes CSVs
        import importlib
        import generate_synthetic as gs
        gs.generate_dataset  # just referencing to avoid lint warning

        # Re-run as subprocess to get the prints
        os.system(f"python {ML_DIR / 'generate_synthetic.py'}")

    train_df, val_df = load_data(use_real=args.use_real)

    # ── Model 1: Interview predictor ──────────────────────────────────────────
    X_tr, y_tr, w_tr = get_X_y(train_df, "got_interview")
    X_va, y_va, _    = get_X_y(val_df,   "got_interview")

    interview_model = train_classifier(X_tr, y_tr, X_va, y_va, w_tr, "Interview Predictor")
    iv_importance = feature_importance_report(interview_model)

    joblib.dump(interview_model, INTERVIEW_MODEL_PATH, compress=3)
    print(f"\n   Saved → {INTERVIEW_MODEL_PATH}")

    # ── Model 2: Offer predictor (conditional on interview) ───────────────────
    # Train only on rows where an interview happened (realistic conditioning)
    tr_iv = train_df[train_df["got_interview"] == 1].copy()
    va_iv = val_df[val_df["got_interview"] == 1].copy()

    if len(tr_iv) < 30:
        print("\n   WARNING: Too few interview=1 rows to train offer model reliably. "
              "Using all rows as fallback.")
        tr_iv = train_df.copy()
        va_iv = val_df.copy()

    X_tr2, y_tr2, w_tr2 = get_X_y(tr_iv, "got_offer")
    X_va2, y_va2, _     = get_X_y(va_iv, "got_offer")

    offer_model = train_classifier(X_tr2, y_tr2, X_va2, y_va2, w_tr2, "Offer Predictor")
    of_importance = feature_importance_report(offer_model)

    joblib.dump(offer_model, OFFER_MODEL_PATH, compress=3)
    print(f"\n   Saved → {OFFER_MODEL_PATH}")

    # ── Model metadata ────────────────────────────────────────────────────────
    meta = {
        "trained_at": datetime.utcnow().isoformat() + "Z",
        "n_train": int(len(train_df)),
        "n_val": int(len(val_df)),
        "used_real_data": args.use_real,
        "feature_names": FEATURE_NAMES,
        "n_features": N_FEATURES,
        "models": {
            "interview": str(INTERVIEW_MODEL_PATH.name),
            "offer": str(OFFER_MODEL_PATH.name),
        },
        "feature_importance": {
            "interview": {k: round(v, 5) for k, v in list(iv_importance.items())[:10]},
            "offer":     {k: round(v, 5) for k, v in list(of_importance.items())[:10]},
        },
        "version": "1.0.0",
    }
    with open(META_PATH, "w") as f:
        json.dump(meta, f, indent=2)
    print(f"\n   Meta  → {META_PATH}")

    print("\n" + "=" * 60)
    print("  Training complete!")
    print(f"  Start prediction server: python 5_predict.py")
    print("=" * 60)


if __name__ == "__main__":
    main()
