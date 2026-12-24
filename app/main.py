"""FastAPI backend for SI-BAHARI Maritime Intelligence & Monitoring Platform."""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Literal

import geopandas as gpd
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from pyproj import Geod

from app.services.cv_detector import PREVIEW_DIR, analyze_sar_geotiff
from app.services.spatial_engine import METERS_PER_NM, PATROL_SPEED_KNOTS, build_spatial_analytics

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"
SAMPLES_DIR = DATA_DIR / "samples"
RAW_DIR = DATA_DIR / "raw"
STATIC_DIR = Path(__file__).resolve().parent / "static"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
STATUS_STORE_PATH = PROCESSED_DIR / "alert_statuses.json"

GEOD = Geod(ellps="WGS84")
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB limit

LAYER_FILES = {
    "eez": PROCESSED_DIR / "indonesia_eez.geojson",
    "outer_borders": PROCESSED_DIR / "indonesia_outer_borders.geojson",
    "wpp": PROCESSED_DIR / "indonesia_wpp.geojson",
    "mpa": PROCESSED_DIR / "indonesia_mpa.geojson",
    "alki": PROCESSED_DIR / "indonesia_alki.geojson",
    "patrol_bases": PROCESSED_DIR / "patrol_bases.geojson",
    "events": PROCESSED_DIR / "alerts_events.geojson",
}

app = FastAPI(
    title="SI-BAHARI Maritime Intelligence Platform",
    description="Platform pemantauan Dark Vessel, ZEE Indonesia, WPP-NRI, MPA, ALKI, dan Computer Vision Citra SAR.",
    version="1.1.0",
)

_raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
_cors_origins = (
    ["*"]
    if _raw_origins == "*"
    else [origin.strip() for origin in _raw_origins.split(",") if origin.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="assets")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class AlertStatusUpdate(BaseModel):
    status: Literal["Baru", "Investigasi", "Patroli Dikirim", "Selesai", "False Alarm"]
    note: str = ""


def _load_status_overrides() -> dict[str, dict]:
    if not STATUS_STORE_PATH.exists():
        return {}
    return json.loads(STATUS_STORE_PATH.read_text(encoding="utf-8"))


def _save_status_overrides(overrides: dict[str, dict]) -> None:
    STATUS_STORE_PATH.write_text(json.dumps(overrides, indent=2), encoding="utf-8")


@app.get("/")
def serve_index() -> FileResponse:
    dist_index = FRONTEND_DIST_DIR / "index.html"
    if dist_index.exists():
        return FileResponse(dist_index)
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/hero-maritime.jpg")
def serve_hero_image() -> FileResponse:
    for p in (FRONTEND_DIST_DIR / "hero-maritime.jpg", BASE_DIR / "frontend" / "public" / "hero-maritime.jpg"):
        if p.exists():
            return FileResponse(p)
    raise HTTPException(status_code=404, detail="Hero image not found")


@app.get("/zee-preview.png")
def serve_zee_preview() -> FileResponse:
    for p in (FRONTEND_DIST_DIR / "zee-preview.png", BASE_DIR / "frontend" / "public" / "zee-preview.png"):
        if p.exists():
            return FileResponse(p)
    raise HTTPException(status_code=404, detail="ZEE preview not found")


def _get_sample_tif() -> Path:
    for candidate in (
        SAMPLES_DIR / "sample_sentinel1_batam.tif",
        RAW_DIR / "sample_sentinel1_batam.tif",
    ):
        if candidate.exists():
            return candidate
    return SAMPLES_DIR / "sample_sentinel1_batam.tif"


@app.get("/api/health")
def health_check() -> dict:
    files_ok = {k: p.exists() for k, p in LAYER_FILES.items()}
    files_ok["alerts"] = (PROCESSED_DIR / "alerts_dark_vessels.geojson").exists()
    files_ok["summary"] = (PROCESSED_DIR / "analytics_summary.json").exists()
    files_ok["cv_benchmark"] = (PROCESSED_DIR / "cv_evaluation_report.json").exists()
    files_ok["sample_tif"] = _get_sample_tif().exists()
    files_ok["frontend_dist"] = (FRONTEND_DIST_DIR / "index.html").exists()
    return {"status": "ok", "datasets": files_ok}


@app.get("/api/summary")
def get_summary() -> JSONResponse:
    path = PROCESSED_DIR / "analytics_summary.json"
    if not path.exists():
        summary = build_spatial_analytics()
        return JSONResponse(summary)
    return JSONResponse(json.loads(path.read_text(encoding="utf-8")))


@app.get("/api/layers/{layer_name}")
def get_layer(layer_name: str) -> JSONResponse:
    path = LAYER_FILES.get(layer_name)
    if not path or not path.exists():
        raise HTTPException(status_code=404, detail=f"Layer '{layer_name}' tidak ditemukan.")
    return JSONResponse(json.loads(path.read_text(encoding="utf-8")))


@app.get("/api/alerts")
def get_alerts(
    risk_level: str | None = Query(default=None),
    wpp_code: str | None = Query(default=None),
    status: str | None = Query(default=None),
    mpa_only: bool = Query(default=False),
    hide_coastal: bool = Query(default=False),
    hotspot_only: bool = Query(default=False),
    limit: int = Query(default=300, ge=1, le=10000),
) -> JSONResponse:
    path = PROCESSED_DIR / "alerts_dark_vessels.geojson"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Data alerts belum dibuat.")

    data = json.loads(path.read_text(encoding="utf-8"))
    overrides = _load_status_overrides()
    filtered = []

    for feat in data.get("features", []):
        props = feat.get("properties", {})
        aid = props.get("alert_id")
        if aid in overrides:
            props["status"] = overrides[aid].get("status", props.get("status", "Baru"))
            props["officer_note"] = overrides[aid].get("note", "")

        if risk_level and risk_level != "ALL":
            if risk_level == "KRITIS_TINGGI":
                if props.get("risk_level") not in ("KRITIS", "Tinggi"):
                    continue
            elif props.get("risk_level") != risk_level:
                continue
        if wpp_code and wpp_code != "ALL" and props.get("wpp_code") != wpp_code:
            continue
        if status and status != "ALL" and props.get("status") != status:
            continue
        if mpa_only and not props.get("in_mpa"):
            continue
        if hide_coastal and props.get("is_coastal"):
            continue
        if hotspot_only and not props.get("is_hotspot"):
            continue

        filtered.append(feat)
        if len(filtered) >= limit:
            break

    return JSONResponse(
        {
            "type": "FeatureCollection",
            "total_returned": len(filtered),
            "features": filtered,
        }
    )


@app.patch("/api/alerts/{alert_id}/status")
def update_alert_status(alert_id: str, body: AlertStatusUpdate) -> dict:
    overrides = _load_status_overrides()
    overrides[alert_id] = {"status": body.status, "note": body.note}
    _save_status_overrides(overrides)
    return {"alert_id": alert_id, "status": body.status, "note": body.note}


@app.get("/api/alerts/{alert_id}/dispatch")
def get_patrol_dispatch(alert_id: str) -> dict:
    alerts_path = PROCESSED_DIR / "alerts_dark_vessels.geojson"
    bases_path = PROCESSED_DIR / "patrol_bases.geojson"
    data = json.loads(alerts_path.read_text(encoding="utf-8"))

    target = None
    for feat in data.get("features", []):
        if feat.get("properties", {}).get("alert_id") == alert_id:
            target = feat
            break
    if not target:
        raise HTTPException(status_code=404, detail=f"Alert {alert_id} tidak ditemukan.")

    t_lon, t_lat = target["geometry"]["coordinates"]
    bases = gpd.read_file(bases_path)
    options = []
    for _, b in bases.iterrows():
        _, _, dist_m = GEOD.inv(t_lon, t_lat, b.geometry.x, b.geometry.y)
        nm = round(dist_m / METERS_PER_NM, 1)
        eta_h = round(nm / PATROL_SPEED_KNOTS, 1)
        options.append(
            {
                "base_name": b["name"],
                "agency": b["agency"],
                "base_lon": float(b.geometry.x),
                "base_lat": float(b.geometry.y),
                "distance_nm": nm,
                "distance_km": round(dist_m / 1000.0, 1),
                "eta_hours": eta_h,
            }
        )
    options.sort(key=lambda x: x["distance_nm"])
    return {
        "alert_id": alert_id,
        "target": {"lon": t_lon, "lat": t_lat},
        "nearest_bases": options[:3],
    }


@app.get("/api/cv/benchmark")
def get_cv_benchmark() -> JSONResponse:
    path = PROCESSED_DIR / "cv_evaluation_report.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Laporan benchmark CV belum tersedia.")
    return JSONResponse(json.loads(path.read_text(encoding="utf-8")))


@app.post("/api/cv/scan-sample")
def scan_sample_geotiff(
    ship_snr_db: float = Form(default=13.0),
    oil_drop_db: float = Form(default=5.5),
) -> JSONResponse:
    sample_tif = _get_sample_tif()
    if not sample_tif.exists():
        raise HTTPException(status_code=404, detail="Sampel GeoTIFF tidak ditemukan.")
    result = analyze_sar_geotiff(
        sample_tif, ship_snr_db=ship_snr_db, oil_drop_db=oil_drop_db
    )
    return JSONResponse(result)


@app.post("/api/cv/scan-upload")
async def scan_uploaded_geotiff(
    file: UploadFile = File(...),
    ship_snr_db: float = Form(default=13.0),
    oil_drop_db: float = Form(default=5.5),
) -> JSONResponse:
    fname = (file.filename or "").lower()
    if not (fname.endswith(".tif") or fname.endswith(".tiff")):
        raise HTTPException(status_code=400, detail="File harus berformat GeoTIFF (.tif / .tiff).")

    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran file maksimal 25 MB.")

    with tempfile.NamedTemporaryFile(suffix=".tif", delete=False) as tmp:
        tmp.write(content)
        tmp_path = Path(tmp.name)

    try:
        result = analyze_sar_geotiff(
            tmp_path, ship_snr_db=ship_snr_db, oil_drop_db=oil_drop_db
        )
        result["filename"] = file.filename
        return JSONResponse(result)
    finally:
        tmp_path.unlink(missing_ok=True)


@app.get("/api/cv/previews/{filename}")
def get_cv_preview(filename: str) -> FileResponse:
    safe_name = Path(filename).name
    path = PREVIEW_DIR / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Preview tidak ditemukan.")
    return FileResponse(path, media_type="image/png")


@app.post("/api/pipeline/recompute")
def recompute_pipeline() -> JSONResponse:
    summary = build_spatial_analytics()
    return JSONResponse({"status": "recomputed", "totals": summary["totals"]})
