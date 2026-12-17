"""Out-of-sample multi-date cross-validation of SI-BAHARI CV SAR detector against GFW DL SAR detections."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
import rasterio
import requests
from dotenv import load_dotenv
from pyproj import Geod

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.cv_detector import _build_vector_land_mask, analyze_sar_geotiff

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
EVAL_REPORT = BASE_DIR / "data" / "processed" / "cv_evaluation_report.json"

BBOX = [103.85, 1.12, 104.05, 1.28]
EVAL_DATES = [
    ("2026-11-27", "2026-11-28"),
    ("2026-12-08", "2026-12-09"),
]
GEOD = Geod(ellps="WGS84")


def get_cdse_token() -> str:
    load_dotenv(ENV_PATH)
    cid = os.getenv("CDSE_CLIENT_ID", "").strip()
    csec = os.getenv("CDSE_CLIENT_SECRET", "").strip()
    resp = requests.post(
        "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token",
        data={"grant_type": "client_credentials", "client_id": cid, "client_secret": csec},
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()["access_token"]


def fetch_single_pass_tif(date_str: str, token: str) -> Path:
    out_tif = BASE_DIR / "data" / "raw" / f"eval_s1_batam_{date_str.replace('-', '')}.tif"
    if out_tif.exists():
        return out_tif

    evalscript = """//VERSION=3
function setup() {
  return { input: ["VV"], output: { id: "default", bands: 1, sampleType: "FLOAT32" } };
}
function evaluatePixel(samples) { return [samples.VV]; }
"""
    payload = {
        "input": {
            "bounds": {
                "bbox": BBOX,
                "properties": {"crs": "http://www.opengis.net/def/crs/EPSG/0/4326"},
            },
            "data": [
                {
                    "type": "sentinel-1-grd",
                    "dataFilter": {
                        "timeRange": {
                            "from": f"{date_str}T00:00:00Z",
                            "to": f"{date_str}T23:59:59Z",
                        }
                    },
                    "processing": {"orthorectify": True},
                }
            ],
        },
        "output": {
            "width": 512,
            "height": 512,
            "responses": [{"identifier": "default", "format": {"type": "image/tiff"}}],
        },
        "evalscript": evalscript,
    }
    resp = requests.post(
        "https://sh.dataspace.copernicus.eu/api/v1/process",
        headers={"Authorization": f"Bearer {token}", "Accept": "image/tiff"},
        json=payload,
        timeout=90,
    )
    resp.raise_for_status()
    out_tif.parent.mkdir(parents=True, exist_ok=True)
    out_tif.write_bytes(resp.content)
    return out_tif


def fetch_gfw_reference_cells(start_date: str, end_date: str) -> list[tuple[float, float, int]]:
    load_dotenv(ENV_PATH)
    token = os.getenv("GFW_API_TOKEN", "").strip()
    minx, miny, maxx, maxy = BBOX
    geojson_poly = {
        "type": "Polygon",
        "coordinates": [
            [[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy], [minx, miny]]
        ],
    }
    resp = requests.post(
        "https://gateway.api.globalfishingwatch.org/v3/4wings/report",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        params={
            "spatial-resolution": "HIGH",
            "temporal-resolution": "DAILY",
            "datasets[0]": "public-global-sar-presence:latest",
            "date-range": f"{start_date},{end_date}",
            "format": "JSON",
        },
        json={"geojson": geojson_poly},
        timeout=60,
    )
    resp.raise_for_status()
    data = resp.json()
    entries = data.get("entries", [])
    if not entries:
        return []
    key = next(iter(entries[0].keys()))
    rows = entries[0].get(key) or []
    return [
        (float(r["lon"]), float(r["lat"]), int(r.get("detections", 1)))
        for r in rows
        if r.get("date") == start_date
    ]


def run_baseline_detector(tif_path: Path, use_cfar: bool, use_land_mask: bool) -> list[tuple[float, float]]:
    with rasterio.open(tif_path) as src:
        band = src.read(1).astype(np.float32)
        transform = src.transform
        crs = src.crs

    valid = np.isfinite(band) & (band > 0)
    if use_land_mask:
        valid &= ~_build_vector_land_mask(band.shape, transform, crs, buffer_m=250.0)

    safe = np.where(valid, np.clip(band, 1e-6, None), 1e-6)
    db = 10.0 * np.log10(safe)
    sea_med = float(np.median(db[valid]))

    if use_cfar:
        db_f = np.where(valid, db, sea_med).astype(np.float32)
        bg = cv2.GaussianBlur(db_f, (31, 31), sigmaX=9.0)
        mask = valid & ((db_f - bg) >= 10.5) & (db_f >= sea_med + 9.0) & (band >= 0.25)
        if use_land_mask:
            mask &= bg <= sea_med + 5.5
    else:
        mask = valid & (band >= 0.25)

    mask_u8 = cv2.dilate(mask.astype(np.uint8), np.ones((2, 2), np.uint8), iterations=1)
    n, _, stats, centroids = cv2.connectedComponentsWithStats(mask_u8, connectivity=8)
    pts = []
    for lbl in range(1, n):
        area = int(stats[lbl][4])
        if area < 2 or area > 120:
            continue
        cx, cy = float(centroids[lbl][0]), float(centroids[lbl][1])
        lon, lat = rasterio.transform.xy(transform, cy, cx, offset="center")
        pts.append((float(lon), float(lat)))
    return pts


def evaluate_against_gfw(
    pred_pts: list[tuple[float, float]], gfw_cells: list[tuple[float, float, int]], match_m: float = 1200.0
) -> dict[str, float | int]:
    """Compare unique 0.01-deg cells predicted by CV vs GFW Deep-Learning SAR cells."""
    pred_cells = sorted({(round(lon, 2), round(lat, 2)) for lon, lat in pred_pts})
    ref_cells = [(lon, lat) for lon, lat, _ in gfw_cells]

    tp_pred = 0
    matched_ref = set()
    for plon, plat in pred_cells:
        best_j = None
        best_d = 1e12
        for j, (rlon, rlat) in enumerate(ref_cells):
            _, _, d = GEOD.inv(plon, plat, rlon, rlat)
            if d <= match_m and d < best_d:
                best_d = d
                best_j = j
        if best_j is not None:
            tp_pred += 1
            matched_ref.add(best_j)

    fp = len(pred_cells) - tp_pred
    tp_ref = len(matched_ref)
    fn = len(ref_cells) - tp_ref

    precision = tp_pred / max(len(pred_cells), 1)
    recall = tp_ref / max(len(ref_cells), 1)
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    return {
        "raw_ship_detections": len(pred_pts),
        "pred_001deg_cells": len(pred_cells),
        "gfw_ref_cells": len(ref_cells),
        "matched_cells_tp": tp_pred,
        "false_positive_cells": fp,
        "missed_gfw_cells_fn": fn,
        "precision": round(precision, 3),
        "recall": round(recall, 3),
        "f1_score": round(f1, 3),
    }


def main() -> None:
    cdse_token = get_cdse_token()
    full_report: dict = {"bbox": BBOX, "dates": {}}

    for start_d, end_d in EVAL_DATES:
        print(f"\n=== Evaluasi Lintasan Sentinel-1: {start_d} ===")
        tif = fetch_single_pass_tif(start_d, cdse_token)
        gfw_cells = fetch_gfw_reference_cells(start_d, end_d)
        print(f"Referensi GFW: {len(gfw_cells)} sel (total deteksi={sum(c[2] for c in gfw_cells)})")

        models = {
            "1. Naive Global Threshold": run_baseline_detector(tif, False, False),
            "2. CFAR Lokal (tanpa Land Mask)": run_baseline_detector(tif, True, False),
            "3. SI-BAHARI (CFAR + Land Mask, SNR=10.5 dB)": [
                tuple(f["geometry"]["coordinates"])
                for f in analyze_sar_geotiff(tif, ship_snr_db=10.5)["geojson"]["features"]
                if f["properties"]["kind"] == "ship_candidate"
            ],
            "4. SI-BAHARI Tuned (CFAR + Land Mask, SNR=13.0 dB)": [
                tuple(f["geometry"]["coordinates"])
                for f in analyze_sar_geotiff(tif, ship_snr_db=13.0)["geojson"]["features"]
                if f["properties"]["kind"] == "ship_candidate"
            ],
        }

        date_res = {"gfw_ref_cells": len(gfw_cells), "models": {}}
        for name, pts in models.items():
            m = evaluate_against_gfw(pts, gfw_cells)
            date_res["models"][name] = m
            print(
                f"  - {name}: Det={m['raw_ship_detections']} | "
                f"P={m['precision']} | R={m['recall']} | F1={m['f1_score']}"
            )
        full_report["dates"][start_d] = date_res

    EVAL_REPORT.write_text(json.dumps(full_report, indent=2), encoding="utf-8")
    print(f"\nLaporan evaluasi multi-tanggal tersimpan di {EVAL_REPORT}")


if __name__ == "__main__":
    main()
