"""
Persistent NDJSON inference worker for the Argus TypeScript/Node.js web server.

Loads argus_model.pkl once at startup and handles prediction, Shapley attribution,
and historical dataset queries over stdin/stdout JSON lines.
"""

from __future__ import annotations

import json
import os
import sys
import warnings
from pathlib import Path
from typing import Any

import pandas as pd

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from argus_core import (  # noqa: E402
    AU_KM,
    LUNAR_DISTANCE_KM,
    PHA_DIAMETER_BENCHMARK_M,
    PHA_H_MAX,
    PHA_MOID_AU,
    PHA_MOID_KM,
    PHA_MOID_LD,
    RAW_COLUMNS,
    build_reasoning,
    featurize,
    load_bundle,
    load_dataset,
    percentile_of,
    shapley_attribution,
)

ML_FLAG_THRESHOLD = 0.40
MODEL_PATH = ROOT_DIR / "argus_model.pkl"
DATASET_PATH = ROOT_DIR / "nasa_neo_dataset.csv"

_BUNDLE: dict[str, Any] | None = None
_DATASET_CACHE: tuple[pd.DataFrame, dict[str, Any]] | None = None


def get_bundle() -> dict[str, Any]:
    global _BUNDLE
    if _BUNDLE is None:
        _BUNDLE = load_bundle(str(MODEL_PATH))
    return _BUNDLE


def get_dataset() -> tuple[pd.DataFrame, dict[str, Any]]:
    """Load and cache the cleaned dataset merged with asteroid names and diameter ranges."""
    global _DATASET_CACHE
    if _DATASET_CACHE is None:
        clean_df, report = load_dataset(str(DATASET_PATH))
        meta_cols = ["asteroid_id", "name", "diameter_min", "diameter_max"]
        if "close_approach_date" in clean_df.columns:
            meta_cols.append("close_approach_date")
        raw_meta = pd.read_csv(
            str(DATASET_PATH),
            usecols=lambda c: c in set(meta_cols),
        )
        raw_meta = raw_meta[raw_meta["asteroid_id"].notna()].copy()
        raw_meta["asteroid_id"] = raw_meta["asteroid_id"].astype("int64")
        subset = ["asteroid_id"] + (
            ["close_approach_date"] if "close_approach_date" in raw_meta.columns else []
        )
        raw_meta = raw_meta.drop_duplicates(subset=subset)
        merged = clean_df.merge(raw_meta, on=subset, how="left")
        _DATASET_CACHE = (merged, report)
    return _DATASET_CACHE


def classify_threat(nasa_hazardous: bool, ml_risk_score: float) -> tuple[str, str]:
    """Mirror predict.py's assessment rules exactly."""
    if nasa_hazardous:
        if ml_risk_score >= 75:
            threat_level = "HIGH"
        elif ml_risk_score >= 40:
            threat_level = "MEDIUM"
        else:
            threat_level = "LOW"
        return threat_level, "POTENTIALLY HAZARDOUS"

    if ml_risk_score >= 75:
        return "REVIEW", "SAFE - ELEVATED ML SIGNAL"
    if ml_risk_score >= 40:
        return "LOW", "LOW HAZARD - ELEVATED ML SIGNAL"
    return "LOW", "LOW HAZARD"


def score_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not items:
        return []

    bundle = get_bundle()
    model = bundle["model"]
    background = bundle["background"]
    reference = bundle["reference"]

    raw_rows = [
        {
            "diameter_m": float(item["diameter_m"]),
            "velocity_kmh": float(item["velocity_kmh"]),
            "miss_km": float(item["miss_km"]),
            "magnitude": float(item["magnitude"]),
        }
        for item in items
    ]

    features_df = featurize(pd.DataFrame(raw_rows, columns=RAW_COLUMNS))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        probabilities = model.predict_proba(features_df)

    results: list[dict[str, Any]] = []
    for item, raw, proba in zip(items, raw_rows, probabilities):
        safe_prob = float(proba[0])
        hazard_prob = float(proba[1])
        ml_risk_score = hazard_prob * 100.0
        prediction = int(hazard_prob >= ML_FLAG_THRESHOLD)
        nasa_hazardous = bool(item.get("nasa_hazardous", False))

        threat_level, final_prediction = classify_threat(nasa_hazardous, ml_risk_score)
        attribution = shapley_attribution(model, raw, background)

        d_range = item.get("diameter_range_m")
        diameter_range_tuple = (
            (float(d_range[0]), float(d_range[1]))
            if isinstance(d_range, (list, tuple)) and len(d_range) == 2
            else None
        )

        reasoning = build_reasoning(
            raw,
            attribution,
            reference,
            nasa_hazardous=nasa_hazardous,
            ml_risk_score=ml_risk_score,
            diameter_range_m=diameter_range_tuple,
        )

        results.append(
            {
                "id": str(item.get("id", "custom")),
                "name": str(item.get("name", "Custom Asteroid")),
                "diameter": raw["diameter_m"],
                "velocity": raw["velocity_kmh"],
                "miss_distance": raw["miss_km"],
                "miss_ld": raw["miss_km"] / LUNAR_DISTANCE_KM,
                "miss_au": raw["miss_km"] / AU_KM,
                "velocity_kms": raw["velocity_kmh"] / 3600.0,
                "magnitude": raw["magnitude"],
                "diameter_range_m": list(diameter_range_tuple) if diameter_range_tuple else None,
                "close_approach_date": item.get("close_approach_date"),
                "nasa_jpl_url": item.get("nasa_jpl_url"),
                "ml_risk_score": ml_risk_score,
                "threat_level": threat_level,
                "prediction": prediction,
                "safe_probability": safe_prob,
                "hazardous_probability": hazard_prob,
                "nasa_hazardous": nasa_hazardous,
                "final_prediction": final_prediction,
                "attribution": attribution,
                "reasoning": reasoning,
                "percentiles": {
                    "velocity": percentile_of(raw["velocity_kmh"], reference, "velocity_kmh"),
                    "diameter": percentile_of(raw["diameter_m"], reference, "diameter_m"),
                },
            }
        )

    return results


def handle_health(_payload: dict[str, Any]) -> dict[str, Any]:
    bundle = get_bundle()
    return {
        "worker_ready": True,
        "model_meta": bundle["meta"],
        "constants": {
            "LUNAR_DISTANCE_KM": LUNAR_DISTANCE_KM,
            "AU_KM": AU_KM,
            "PHA_H_MAX": PHA_H_MAX,
            "PHA_MOID_AU": PHA_MOID_AU,
            "PHA_MOID_KM": PHA_MOID_KM,
            "PHA_MOID_LD": PHA_MOID_LD,
            "PHA_DIAMETER_BENCHMARK_M": PHA_DIAMETER_BENCHMARK_M,
            "ML_FLAG_THRESHOLD": ML_FLAG_THRESHOLD,
        },
    }


def handle_predict_batch(payload: dict[str, Any]) -> dict[str, Any]:
    items = payload.get("items", [])
    results = score_items(items)
    results.sort(key=lambda x: x["ml_risk_score"], reverse=True)
    return {"results": results}


def handle_dataset_overview(_payload: dict[str, Any]) -> dict[str, Any]:
    df, report = get_dataset()
    recent_dates: list[dict[str, Any]] = []
    if "close_approach_date" in df.columns:
        grouped = (
            df.groupby("close_approach_date")["hazardous"]
            .agg(total="count", hazardous="sum")
            .sort_index(ascending=False)
            .head(30)
        )
        for date_val, row in grouped.iterrows():
            recent_dates.append(
                {
                    "date": str(date_val),
                    "total": int(row["total"]),
                    "hazardous": int(row["hazardous"]),
                }
            )
    return {
        "date_min": report.get("date_min", ""),
        "date_max": report.get("date_max", ""),
        "rows_clean": report["rows_clean"],
        "unique_asteroids": report["unique_asteroids"],
        "hazardous_rate": report["hazardous_rate"],
        "recent_dates": recent_dates,
    }


def handle_dataset_query(payload: dict[str, Any]) -> dict[str, Any]:
    df, report = get_dataset()
    filtered = df

    date_filter = (payload.get("date") or "").strip()
    if date_filter and "close_approach_date" in filtered.columns:
        filtered = filtered[filtered["close_approach_date"] == date_filter]

    search = (payload.get("search") or "").strip().lower()
    if search:
        id_match = filtered["asteroid_id"].astype(str).str.contains(search, na=False)
        if "name" in filtered.columns:
            name_match = filtered["name"].astype(str).str.lower().str.contains(search, regex=False, na=False)
            filtered = filtered[id_match | name_match]
        else:
            filtered = filtered[id_match]

    hazardous_filter = (payload.get("hazardous") or "all").lower()
    if hazardous_filter == "hazardous":
        filtered = filtered[filtered["hazardous"] == 1]
    elif hazardous_filter == "safe":
        filtered = filtered[filtered["hazardous"] == 0]

    total_matching = int(len(filtered))
    limit = max(1, min(int(payload.get("limit", 40)), 100))

    if "close_approach_date" in filtered.columns and not date_filter:
        filtered = filtered.sort_values(
            by=["hazardous", "close_approach_date", "diameter_m"],
            ascending=[False, False, False],
        )
    else:
        filtered = filtered.sort_values(
            by=["hazardous", "diameter_m"],
            ascending=[False, False],
        )

    sample = filtered.head(limit)
    items: list[dict[str, Any]] = []
    for _, row in sample.iterrows():
        d_min = row.get("diameter_min")
        d_max = row.get("diameter_max")
        d_range = (
            [float(d_min) * 1000.0, float(d_max) * 1000.0]
            if pd.notna(d_min) and pd.notna(d_max)
            else None
        )
        name_val = row.get("name")
        display_name = str(name_val) if pd.notna(name_val) else f"Asteroid {int(row['asteroid_id'])}"
        items.append(
            {
                "id": str(int(row["asteroid_id"])),
                "name": display_name,
                "diameter_m": float(row["diameter_m"]),
                "velocity_kmh": float(row["velocity_kmh"]),
                "miss_km": float(row["miss_km"]),
                "magnitude": float(row["magnitude"]),
                "diameter_range_m": d_range,
                "nasa_hazardous": bool(int(row["hazardous"]) == 1),
                "close_approach_date": (
                    str(row["close_approach_date"])
                    if "close_approach_date" in sample.columns and pd.notna(row.get("close_approach_date"))
                    else None
                ),
                "nasa_jpl_url": f"https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr={int(row['asteroid_id'])}",
            }
        )

    results = score_items(items)
    results.sort(key=lambda x: x["ml_risk_score"], reverse=True)

    return {
        "total_matching": total_matching,
        "returned": len(results),
        "date_min": report.get("date_min", ""),
        "date_max": report.get("date_max", ""),
        "results": results,
    }


HANDLERS = {
    "health": handle_health,
    "predict_batch": handle_predict_batch,
    "dataset_overview": handle_dataset_overview,
    "dataset_query": handle_dataset_query,
}


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")

    # Warm the model bundle immediately on startup so requests stay fast.
    get_bundle()
    sys.stdout.write(json.dumps({"event": "ready"}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            action = req.get("action")
            payload = req.get("payload") or {}
            handler = HANDLERS.get(action)
            if handler is None:
                raise ValueError(f"Unknown worker action: {action}")
            data = handler(payload)
            response = {"id": req_id, "ok": True, "data": data}
        except Exception as exc:  # noqa: BLE001
            response = {"id": req_id, "ok": False, "error": f"{type(exc).__name__}: {exc}"}

        sys.stdout.write(json.dumps(response) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
