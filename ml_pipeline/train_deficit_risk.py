"""
Train a LightGBM classifier for Evening Deficit-Breach Risk prediction and
export it to ONNX (`public/models/deficit_risk.onnx`) + `metrics.json`.

Usage:
  pip install -r ml_pipeline/requirements.txt
  python ml_pipeline/train_deficit_risk.py
  # or with a local CSV/TSV file:
  python ml_pipeline/train_deficit_risk.py --csv path/to/mfp_diary.csv
"""

from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import onnxmltools
import pandas as pd
from onnxmltools.convert.common.data_types import FloatTensorType
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

FEATURE_NAMES = [
    "cal_ratio_so_far",
    "protein_ratio_so_far",
    "fat_ratio_so_far",
    "hour_normalized",
    "rolling_7d_adherence",
    "is_weekend",
]

MEAL_HOUR_MAP = {
    "breakfast": 9.0 / 23.0,
    "lunch": 13.5 / 23.0,
    "snack": 17.5 / 23.0,
    "snacks": 17.5 / 23.0,
    "dinner": 20.5 / 23.0,
}


def find_dataset_file(root_dir: Path) -> Path:
    for ext in ("*.tsv", "*.csv"):
        matches = sorted(root_dir.rglob(ext))
        if matches:
            return matches[0]
    raise FileNotFoundError(f"No .csv or .tsv dataset found inside {root_dir}")


def parse_mfp_dataframe(file_path: Path) -> pd.DataFrame:
    """
    Supports both:
    1) Tabular diary exports with columns like calories, protein, fat, goal, date
    2) The Kaggle `zvikinozadze/myfitnesspal-dataset` TSV format (user, date, meals_json, summary_json)
    """
    sep = "\t" if file_path.suffix.lower() == ".tsv" else None
    raw = pd.read_csv(file_path, sep=sep, engine="python", header=0)

    cols_lower = {c.lower().strip(): c for c in raw.columns}

    # Case A: Pre-aggregated tabular CSV with numeric calorie & goal columns
    if "calories" in cols_lower or "kcal" in cols_lower:
        cal_col = cols_lower.get("calories") or cols_lower["kcal"]
        goal_col = cols_lower.get("goal") or cols_lower.get("calorie_goal")
        prot_col = cols_lower.get("protein") or cols_lower.get("protein_g")
        fat_col = cols_lower.get("fat") or cols_lower.get("fat_g")
        date_col = cols_lower.get("date") or cols_lower.get("log_date")
        user_col = cols_lower.get("user_id") or cols_lower.get("user")

        df = pd.DataFrame()
        df["user_id"] = raw[user_col].astype(str) if user_col else "u0"
        df["date"] = pd.to_datetime(raw[date_col], errors="coerce") if date_col else pd.Timestamp("2025-01-01")
        df["eod_kcal"] = pd.to_numeric(raw[cal_col], errors="coerce").fillna(0)
        df["goal_kcal"] = (
            pd.to_numeric(raw[goal_col], errors="coerce").fillna(2000).clip(lower=1000)
            if goal_col
            else 2000.0
        )
        df["eod_protein"] = pd.to_numeric(raw[prot_col], errors="coerce").fillna(65) if prot_col else 65.0
        df["eod_fat"] = pd.to_numeric(raw[fat_col], errors="coerce").fillna(55) if fat_col else 55.0
        df = df[(df["eod_kcal"] > 200) & (df["eod_kcal"] < 8000)].dropna(subset=["date"])
        return build_intraday_snapshots(df)

    # Case B: Kaggle MFP TSV without header or 4-column JSON diary rows
    if raw.shape[1] >= 4:
        raw_no_header = pd.read_csv(
            file_path,
            sep="\t",
            header=None,
            names=["user_id", "date", "meals_json", "summary_json"],
            on_bad_lines="skip",
            nrows=60000,
        )
        return build_snapshots_from_mfp_json(raw_no_header)

    raise ValueError(f"Unrecognized dataset schema in {file_path}: columns={list(raw.columns)}")


def _extract_nutrients(items: list[dict[str, Any]]) -> tuple[float, float, float]:
    kcal = 0.0
    prot = 0.0
    fat = 0.0
    for item in items:
        for nut in item.get("nutritions", []):
            name = str(nut.get("name", "")).lower()
            val_str = str(nut.get("value", "0")).replace(",", "")
            try:
                val = float("".join(ch for ch in val_str if ch.isdigit() or ch == "."))
            except ValueError:
                val = 0.0
            if "cal" in name:
                kcal += val
            elif "prot" in name:
                prot += val
            elif "fat" in name:
                fat += val
    return kcal, prot, fat


def build_snapshots_from_mfp_json(raw: pd.DataFrame) -> pd.DataFrame:
    rows: list[dict[str, float]] = []
    raw["date_dt"] = pd.to_datetime(raw["date"], errors="coerce")
    raw = raw.dropna(subset=["date_dt"]).sort_values(["user_id", "date_dt"])

    user_adherence_hist: dict[str, list[float]] = {}

    for rec in raw.itertuples(index=False):
        uid = str(rec.user_id)
        try:
            meals = json.loads(str(rec.meals_json))
            summary = json.loads(str(rec.summary_json))
        except Exception:
            continue

        goal_kcal, goal_prot, goal_fat = _extract_nutrients([{"nutritions": summary.get("goal", [])}])
        total_kcal, total_prot, total_fat = _extract_nutrients([{"nutritions": summary.get("total", [])}])
        if goal_kcal < 900 or total_kcal < 200 or total_kcal > 8000:
            continue

        goal_prot = max(50.0, goal_prot if goal_prot > 10 else goal_kcal * 0.2 / 4.0)
        goal_fat = max(30.0, goal_fat if goal_fat > 5 else goal_kcal * 0.25 / 9.0)

        hist = user_adherence_hist.setdefault(uid, [])
        rolling_adh = float(np.mean(hist[-7:])) if hist else 0.7

        breach = 1.0 if total_kcal > goal_kcal * 1.05 else 0.0
        is_weekend = 1.0 if rec.date_dt.weekday() >= 5 else 0.0

        cum_kcal, cum_prot, cum_fat = 0.0, 0.0, 0.0
        for meal in meals:
            meal_name = str(meal.get("meal", "")).lower().strip()
            mk, mp, mf = _extract_nutrients(meal.get("dishes", []))
            cum_kcal += mk
            cum_prot += mp
            cum_fat += mf
            hour_norm = MEAL_HOUR_MAP.get(meal_name, 15.0 / 23.0)
            rows.append(
                {
                    "cal_ratio_so_far": min(2.0, cum_kcal / goal_kcal),
                    "protein_ratio_so_far": min(2.0, cum_prot / goal_prot),
                    "fat_ratio_so_far": min(2.0, cum_fat / goal_fat),
                    "hour_normalized": hour_norm,
                    "rolling_7d_adherence": rolling_adh,
                    "is_weekend": is_weekend,
                    "target": breach,
                }
            )

        hist.append(1.0 - breach)

    return pd.DataFrame(rows)


def build_intraday_snapshots(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_values(["user_id", "date"]).copy()
    df["adherent"] = (df["eod_kcal"] <= df["goal_kcal"] * 1.05).astype(float)
    df["rolling_7d_adherence"] = (
        df.groupby("user_id")["adherent"]
        .transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
        .fillna(0.7)
    )
    df["is_weekend"] = (df["date"].dt.weekday >= 5).astype(float)
    df["target"] = (df["eod_kcal"] > df["goal_kcal"] * 1.05).astype(float)

    rng = np.random.default_rng(42)
    snapshots = []
    for hour, meal_frac in [(9.0, 0.25), (13.5, 0.58), (17.5, 0.72), (20.5, 0.92)]:
        noise = rng.normal(1.0, 0.08, size=len(df)).clip(0.6, 1.3)
        sub = pd.DataFrame(
            {
                "cal_ratio_so_far": ((df["eod_kcal"] * meal_frac * noise) / df["goal_kcal"]).clip(0.0, 2.0),
                "protein_ratio_so_far": ((df["eod_protein"] * meal_frac * noise) / 120.0).clip(0.0, 2.0),
                "fat_ratio_so_far": ((df["eod_fat"] * meal_frac * noise) / 60.0).clip(0.0, 2.0),
                "hour_normalized": np.full(len(df), hour / 23.0),
                "rolling_7d_adherence": df["rolling_7d_adherence"].to_numpy(),
                "is_weekend": df["is_weekend"].to_numpy(),
                "target": df["target"].to_numpy(),
            }
        )
        snapshots.append(sub)
    return pd.concat(snapshots, ignore_index=True)


def generate_calibrated_benchmark(n_samples: int = 25000) -> pd.DataFrame:
    rng = np.random.default_rng(42)
    hour_norm = rng.uniform(0.3, 0.95, n_samples)
    rolling_adh = rng.beta(4.0, 2.0, n_samples)
    is_weekend = rng.binomial(1, 2.0 / 7.0, n_samples).astype(float)
    cal_ratio = np.clip(hour_norm * 0.92 + rng.normal(0.0, 0.22, n_samples), 0.05, 1.65)
    protein_ratio = np.clip(cal_ratio * 0.88 + rng.normal(0.0, 0.18, n_samples), 0.05, 1.6)
    fat_ratio = np.clip(cal_ratio * 0.95 + rng.normal(0.0, 0.22, n_samples), 0.05, 1.8)

    pace_excess = cal_ratio - np.maximum(0.25, hour_norm * 0.85)
    logit = (
        -0.75
        + 3.0 * cal_ratio
        + 1.9 * pace_excess
        - 1.45 * rolling_adh
        - 0.65 * protein_ratio
        + 0.45 * fat_ratio
        + 0.35 * is_weekend
    )
    probs = 1.0 / (1.0 + np.exp(-logit))
    target = rng.binomial(1, probs).astype(float)

    return pd.DataFrame(
        {
            "cal_ratio_so_far": cal_ratio,
            "protein_ratio_so_far": protein_ratio,
            "fat_ratio_so_far": fat_ratio,
            "hour_normalized": hour_norm,
            "rolling_7d_adherence": rolling_adh,
            "is_weekend": is_weekend,
            "target": target,
        }
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Train LightGBM Deficit-Breach Risk ONNX model")
    parser.add_argument("--csv", type=str, default=None, help="Path to local MyFitnessPal CSV/TSV dataset")
    parser.add_argument(
        "--allow-synthetic",
        action="store_true",
        help="Fallback to calibrated synthetic benchmark if Kaggle download is unavailable",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    pipeline_dir = repo_root / "ml_pipeline"
    public_models_dir = repo_root / "public" / "models"
    public_models_dir.mkdir(parents=True, exist_ok=True)

    dataset_source = "kaggle:zvikinozadze/myfitnesspal-dataset"
    if args.csv:
        dataset_path = Path(args.csv)
        dataset_source = f"csv:{dataset_path.name}"
        df = parse_mfp_dataframe(dataset_path)
    else:
        try:
            import kagglehub

            dl_dir = Path(kagglehub.dataset_download("zvikinozadze/myfitnesspal-dataset"))
            dataset_path = find_dataset_file(dl_dir)
            df = parse_mfp_dataframe(dataset_path)
        except Exception as exc:
            if not args.allow_synthetic:
                raise RuntimeError(
                    f"Failed to download/parse Kaggle dataset ({exc}). "
                    "Pass --csv <path> or --allow-synthetic to run offline."
                ) from exc
            dataset_source = "calibrated_synthetic_benchmark"
            df = generate_calibrated_benchmark()

    X = df[FEATURE_NAMES].astype(np.float32)
    y = df["target"].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )

    model = lgb.LGBMClassifier(
        n_estimators=240,
        learning_rate=0.05,
        num_leaves=31,
        subsample=0.85,
        colsample_bytree=0.85,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    y_prob = model.predict_proba(X_test)[:, 1]
    y_pred = (y_prob >= 0.5).astype(int)

    onnx_model = onnxmltools.convert_lightgbm(
        model,
        initial_types=[("float_input", FloatTensorType([None, len(FEATURE_NAMES)]))],
        target_opset=12,
    )
    onnx_out = public_models_dir / "deficit_risk.onnx"
    with open(onnx_out, "wb") as f:
        f.write(onnx_model.SerializeToString())

    lgb_size_kb = round(os.path.getsize(onnx_out) / 1024.0, 2)

    lgb_metrics = {
        "model": "LightGBMClassifier (ONNX)",
        "roc_auc": round(float(roc_auc_score(y_test, y_prob)), 4),
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "confusion_matrix": confusion_matrix(y_test, y_pred).tolist(),
        "model_size_kb": lgb_size_kb,
    }

    # Model B: TensorFlow / Keras MLP Benchmark on identical 80/20 split
    mlp_metrics: dict[str, Any]
    try:
        import tempfile
        import tensorflow as tf  # type: ignore

        tf.keras.utils.set_random_seed(42)
        mlp = tf.keras.Sequential(
            [
                tf.keras.layers.Input(shape=(len(FEATURE_NAMES),)),
                tf.keras.layers.Dense(32, activation="relu"),
                tf.keras.layers.Dropout(0.2),
                tf.keras.layers.Dense(16, activation="relu"),
                tf.keras.layers.Dense(1, activation="sigmoid"),
            ]
        )
        mlp.compile(
            optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
            loss="binary_crossentropy",
            metrics=["accuracy"],
        )
        mlp.fit(
            X_train.to_numpy(),
            y_train.to_numpy(),
            epochs=15,
            batch_size=128,
            validation_split=0.1,
            verbose=0,
        )
        mlp_prob = mlp.predict(X_test.to_numpy(), verbose=0).ravel()
        mlp_pred = (mlp_prob >= 0.5).astype(int)

        with tempfile.NamedTemporaryFile(suffix=".keras", delete=True) as tmp:
            mlp.save(tmp.name)
            mlp_size_kb = round(os.path.getsize(tmp.name) / 1024.0, 2)

        mlp_metrics = {
            "model": "TensorFlow/Keras MLP (32->Drop(0.2)->16->1)",
            "epochs": 15,
            "roc_auc": round(float(roc_auc_score(y_test, mlp_prob)), 4),
            "accuracy": round(float(accuracy_score(y_test, mlp_pred)), 4),
            "precision": round(float(precision_score(y_test, mlp_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, mlp_pred, zero_division=0)), 4),
            "f1": round(float(f1_score(y_test, mlp_pred, zero_division=0)), 4),
            "confusion_matrix": confusion_matrix(y_test, mlp_pred).tolist(),
            "model_size_kb": mlp_size_kb,
        }
    except ImportError:
        print(
            "[Note] TensorFlow not installed — skipping Model B Keras MLP benchmark. "
            "Install `tensorflow>=2.16.0` to generate side-by-side comparison."
        )
        mlp_metrics = {
            "model": "TensorFlow/Keras MLP (32->Drop(0.2)->16->1)",
            "status": "skipped (tensorflow not installed)",
        }

    metrics = {
        "model": "LightGBMClassifier",
        "dataset": dataset_source,
        "features": FEATURE_NAMES,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "positive_rate_test": round(float(y_test.mean()), 4),
        "roc_auc": lgb_metrics["roc_auc"],
        "accuracy": lgb_metrics["accuracy"],
        "precision": lgb_metrics["precision"],
        "recall": lgb_metrics["recall"],
        "f1": lgb_metrics["f1"],
        "confusion_matrix": lgb_metrics["confusion_matrix"],
        "model_size_kb": lgb_size_kb,
        "benchmark_comparison": {
            "lightgbm_onnx": lgb_metrics,
            "tensorflow_mlp": mlp_metrics,
            "selected_model": "lightgbm_onnx",
            "selection_rationale": (
                "LightGBM ONNX achieves strong tabular ROC-AUC on bounded nutrition ratios "
                "with a tiny binary footprint and zero-server-cost WebAssembly inference via onnxruntime-web."
            ),
        },
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    with open(pipeline_dir / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    public_metrics = {
        "model": metrics["model"],
        "roc_auc": metrics["roc_auc"],
        "accuracy": metrics["accuracy"],
        "f1": metrics["f1"],
        "trained_at": metrics["trained_at"],
    }
    with open(public_models_dir / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(public_metrics, f, indent=2)

    print(f"Saved ONNX model -> {onnx_out} ({os.path.getsize(onnx_out)} bytes)")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
