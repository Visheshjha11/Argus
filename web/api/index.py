"""
Argus API for Vercel (Python serverless function, FastAPI/ASGI).

Replaces the Express server + Python subprocess bridge from web/src/server so the
whole app deploys on Vercel with no separate backend. Routes, query parameters,
JSON shapes and error messages mirror web/src/server/routes.ts, auth.ts and
nasaService.ts, so the React client needs no changes.

All scoring / dataset / explanation logic is the existing code in
web/python/argus_worker.py and argus_core.py, imported unchanged.
"""

from __future__ import annotations

import hashlib
import hmac
import importlib.util
import json
import math
import os
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests
from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

WEB_DIR = Path(__file__).resolve().parents[1]          # the Vercel Root Directory (web/)
BACKEND_DIR = WEB_DIR / "backend"                       # model, dataset, argus_core.py (bundled copies)
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _load_worker():
    """Import web/python/argus_worker.py unchanged (it is not a package)."""
    path = WEB_DIR / "python" / "argus_worker.py"
    spec = importlib.util.spec_from_file_location("argus_worker", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules["argus_worker"] = module
    spec.loader.exec_module(module)
    # The worker defaults to paths one level above web/; point it at the bundled copies.
    module.MODEL_PATH = BACKEND_DIR / "argus_model.pkl"
    module.DATASET_PATH = BACKEND_DIR / "nasa_neo_dataset.csv"
    return module


worker = _load_worker()

NASA_NEO_FEED_URL = "https://api.nasa.gov/neo/rest/v1/feed"


# ============================================================
# ERRORS: the client reads `body.error`, not FastAPI's `detail`
# ============================================================

class ApiError(Exception):
    def __init__(self, status: int, message: str):
        self.status = status
        self.message = message


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(ApiError)
async def _api_error(_req: Request, exc: ApiError):
    return JSONResponse({"error": exc.message}, status_code=exc.status)


@app.exception_handler(StarletteHTTPException)
async def _http_error(_req: Request, exc: StarletteHTTPException):
    return JSONResponse({"error": str(exc.detail)}, status_code=exc.status_code)


@app.exception_handler(Exception)
async def _unhandled(_req: Request, exc: Exception):
    return JSONResponse({"error": f"{type(exc).__name__}: {exc}"}, status_code=500)


def _msg(err: Exception, fallback: str) -> str:
    return str(err) or fallback


# ============================================================
# AUTH: stateless signed tokens (serverless has no shared memory)
# ============================================================

DEFAULT_PASSWORD = "argusaiaiml"
SESSION_TTL_S = 12 * 60 * 60

_failures = 0
_locked_until = 0.0


def _password() -> str:
    return (os.environ.get("ARGUS_PASSWORD") or "").strip() or DEFAULT_PASSWORD


def _secret() -> bytes:
    explicit = (os.environ.get("ARGUS_AUTH_SECRET") or "").strip()
    return (explicit or f"argus-session|{_password()}").encode("utf-8")


def _sign(expires: int) -> str:
    return hmac.new(_secret(), str(expires).encode(), hashlib.sha256).hexdigest()


def _make_token() -> str:
    expires = int(time.time()) + SESSION_TTL_S
    # random suffix keeps every login token unique
    return f"{expires}.{secrets.token_hex(8)}.{_sign(expires)}"


def _valid_token(token: str) -> bool:
    try:
        expires_s, _nonce, sig = token.split(".")
        expires = int(expires_s)
    except ValueError:
        return False
    return expires >= time.time() and hmac.compare_digest(sig, _sign(expires))


def require_auth(request: Request) -> None:
    header = request.headers.get("authorization", "")
    token = header[7:].strip() if header.startswith("Bearer ") else ""
    if not _valid_token(token):
        raise ApiError(401, "Password required.")


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


# ============================================================
# NASA NeoWs (port of web/src/server/nasaService.ts)
# ============================================================

def _utc_date(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d")


def _map_nasa_object(neo: dict, fallback_date: str) -> dict | None:
    approach = (neo.get("close_approach_data") or [None])[0] or {}
    meters = (neo.get("estimated_diameter") or {}).get("meters") or {}
    d_min = meters.get("estimated_diameter_min")
    d_max = meters.get("estimated_diameter_max")
    vel_str = (approach.get("relative_velocity") or {}).get("kilometers_per_hour")
    miss_str = (approach.get("miss_distance") or {}).get("kilometers")
    mag = neo.get("absolute_magnitude_h")

    numeric = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)  # noqa: E731
    if not (numeric(d_min) and numeric(d_max) and numeric(mag) and vel_str and miss_str):
        return None

    try:
        velocity = float(vel_str)
        miss = float(miss_str)
    except ValueError:
        return None
    diameter = (d_min + d_max) / 2

    if not all(math.isfinite(n) for n in (diameter, velocity, miss, mag)):
        return None
    if diameter <= 0 or velocity <= 0 or miss <= 0:
        return None

    return {
        "id": str(neo.get("id")),
        "name": str(neo.get("name")),
        "diameter_m": diameter,
        "velocity_kmh": velocity,
        "miss_km": miss,
        "magnitude": mag,
        "diameter_range_m": [d_min, d_max],
        "nasa_hazardous": bool(neo.get("is_potentially_hazardous_asteroid")),
        "close_approach_date": approach.get("close_approach_date") or fallback_date,
        "nasa_jpl_url": neo.get("nasa_jpl_url") or None,
    }


def fetch_nasa_neo_feed(api_key: str, start: str | None, end: str | None, mode: str) -> dict:
    now = datetime.now(timezone.utc)
    start_date = start or _utc_date(now - timedelta(days=6))
    end_date = end or _utc_date(now)

    resp = requests.get(
        NASA_NEO_FEED_URL,
        params={"start_date": start_date, "end_date": end_date, "api_key": api_key},
        headers={"Accept": "application/json"},
        timeout=25,
    )
    if not resp.ok:
        reason = f"NASA API returned HTTP {resp.status_code}"
        try:
            body = resp.json()
            msg = body.get("error_message") or (body.get("error") or {}).get("message")
            if msg:
                reason = f"{reason}: {msg}"
        except Exception:  # noqa: BLE001
            pass
        raise RuntimeError(reason)

    by_date = resp.json().get("near_earth_objects") or {}
    available = sorted(
        (d for d, v in by_date.items() if isinstance(v, list) and v), reverse=True
    )
    if not available:
        raise RuntimeError(f"No NASA asteroid data found between {start_date} and {end_date}.")

    active = available[0]
    selected = available if mode == "all_days" else [active]
    items = []
    for d in selected:
        for neo in by_date.get(d) or []:
            mapped = _map_nasa_object(neo, d)
            if mapped:
                items.append(mapped)
    if not items:
        raise RuntimeError("NASA returned approaches, but none contained complete physical telemetry.")

    return {
        "startDate": start_date,
        "endDate": end_date,
        "activeDate": f"{start_date} → {end_date}" if mode == "all_days" else active,
        "availableDates": available,
        "items": items,
    }


# ============================================================
# ROUTES (port of web/src/server/routes.ts)
# ============================================================

router = APIRouter(prefix="/api")


def _api_key() -> str:
    return (os.environ.get("NASA_API_KEY") or "").strip()


def _num(value: Any) -> float:
    """JS Number(): null -> 0, unparsable -> NaN."""
    if value is None:
        return 0.0
    try:
        return float(value)
    except (TypeError, ValueError):
        return float("nan")


@router.post("/auth/login")
async def login(request: Request):
    global _failures, _locked_until
    if time.time() < _locked_until:
        raise ApiError(429, "Too many attempts. Try again in a minute.")
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    candidate = body.get("password") if isinstance(body, dict) else ""
    candidate = candidate if isinstance(candidate, str) else ""
    if not hmac.compare_digest(_digest(candidate), _digest(_password())):
        _failures += 1
        if _failures >= 8:
            _failures = 0
            _locked_until = time.time() + 60
        raise ApiError(401, "Incorrect password.")
    _failures = 0
    return {"token": _make_token()}


@router.get("/auth/check", dependencies=[Depends(require_auth)])
def auth_check():
    return {"ok": True}


@router.get("/health")
def health():
    try:
        wh = worker.handle_health({})
        return {
            "ok": True,
            "worker_ready": wh["worker_ready"],
            "nasa_key_configured": bool(_api_key()),
            "model_meta": wh["model_meta"],
        }
    except Exception as err:  # noqa: BLE001
        return JSONResponse(
            {
                "ok": False,
                "worker_ready": False,
                "nasa_key_configured": bool(_api_key()),
                "error": _msg(err, "Health check failed."),
            },
            status_code=503,
        )


@router.get("/metrics", dependencies=[Depends(require_auth)])
def metrics():
    try:
        parsed = json.loads((BACKEND_DIR / "argus_metrics.json").read_text(encoding="utf-8"))
        wh = worker.handle_health({})
        return {"constants": wh["constants"], **parsed}
    except Exception as err:  # noqa: BLE001
        raise ApiError(500, _msg(err, "Failed to load model metrics."))


@router.get("/neo/live")
def neo_live(startDate: str | None = None, endDate: str | None = None, mode: str | None = None):
    api_key = _api_key()
    if not api_key:
        raise ApiError(
            400,
            "NASA_API_KEY is not configured. Use the Historical Dataset or What-If Simulator, "
            "or add NASA_API_KEY to the project's environment variables.",
        )
    start = startDate.strip() if startDate and startDate.strip() else None
    end = endDate.strip() if endDate and endDate.strip() else None
    feed_mode = "all_days" if mode == "all_days" else "latest_day"

    try:
        feed = fetch_nasa_neo_feed(api_key, start, end, feed_mode)
        scored = worker.handle_predict_batch({"items": feed["items"]})["results"]
        return {
            "source": "nasa_neows",
            "start_date": feed["startDate"],
            "end_date": feed["endDate"],
            "active_date": feed["activeDate"],
            "available_dates": feed["availableDates"],
            "total_detected": len(scored),
            "nasa_hazardous_count": sum(1 for r in scored if r["nasa_hazardous"]),
            "ml_elevated_count": sum(1 for r in scored if r["ml_risk_score"] >= 40),
            "results": scored,
        }
    except Exception as err:  # noqa: BLE001
        raise ApiError(502, _msg(err, "Failed to fetch live NASA NEO feed."))


@router.post("/predict/custom")
async def predict_custom(request: Request):
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    if not isinstance(body, dict):
        body = {}

    diameter = _num(body.get("diameter_m"))
    velocity = _num(body.get("velocity_kmh"))
    miss = _num(body.get("miss_km"))
    magnitude = _num(body.get("magnitude"))
    nasa_hazardous = bool(body.get("nasa_hazardous"))
    raw_name = body.get("name")
    name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else "Simulated NEO"

    if (
        not all(math.isfinite(v) for v in (diameter, velocity, miss, magnitude))
        or diameter <= 0
        or velocity <= 0
        or miss <= 0
    ):
        raise ApiError(
            400,
            "diameter_m, velocity_kmh, and miss_km must be positive numbers, "
            "and magnitude must be finite.",
        )

    try:
        scored = worker.handle_predict_batch(
            {
                "items": [
                    {
                        "id": "simulator",
                        "name": name,
                        "diameter_m": diameter,
                        "velocity_kmh": velocity,
                        "miss_km": miss,
                        "magnitude": magnitude,
                        "nasa_hazardous": nasa_hazardous,
                    }
                ]
            }
        )
        return scored["results"][0]
    except Exception as err:  # noqa: BLE001
        raise ApiError(500, _msg(err, "Prediction failed."))


@router.get("/dataset/overview", dependencies=[Depends(require_auth)])
def dataset_overview():
    try:
        return worker.handle_dataset_overview({})
    except Exception as err:  # noqa: BLE001
        raise ApiError(500, _msg(err, "Failed to read dataset overview."))


@router.get("/dataset/approaches", dependencies=[Depends(require_auth)])
def dataset_approaches(
    date: str = "", search: str = "", hazardous: str = "all", limit: str = "30"
):
    try:
        limit_n = max(1, min(int(limit), 100))
    except ValueError:
        limit_n = 30
    try:
        return worker.handle_dataset_query(
            {"date": date, "search": search, "hazardous": hazardous, "limit": limit_n}
        )
    except Exception as err:  # noqa: BLE001
        raise ApiError(500, _msg(err, "Failed to query dataset."))


@router.get("/assets/tree", dependencies=[Depends(require_auth)])
def asset_tree():
    path = BACKEND_DIR / "argus_tree.png"
    if not path.is_file():
        raise ApiError(404, "argus_tree.png not found.")
    return FileResponse(path, media_type="image/png")


app.include_router(router)
