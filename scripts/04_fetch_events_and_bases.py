"""Generate Indonesia patrol base GeoJSON and fetch sample GFW loitering/encounter events."""

import json
import os
from pathlib import Path
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
BASES_OUT = BASE_DIR / "data" / "processed" / "patrol_bases.geojson"
EVENTS_OUT = BASE_DIR / "data" / "processed" / "sample_events_indonesia.json"

PATROL_BASES = [
    {"name": "Pangkalan Batam (Zona Barat)", "agency": "Bakamla / PSDKP", "lon": 104.01, "lat": 1.15},
    {"name": "Pos Pengawasan Ranai - Natuna", "agency": "PSDKP / TNI AL", "lon": 108.39, "lat": 3.94},
    {"name": "Pangkalan Pontianak", "agency": "PSDKP", "lon": 109.33, "lat": -0.02},
    {"name": "Pangkalan Bitung (Zona Tengah)", "agency": "Bakamla / PSDKP", "lon": 125.19, "lat": 1.44},
    {"name": "Pangkalan Benoa - Bali", "agency": "PSDKP", "lon": 115.21, "lat": -8.74},
    {"name": "Pangkalan Kupang", "agency": "PSDKP", "lon": 123.58, "lat": -10.17},
    {"name": "Pangkalan Ambon (Zona Timur)", "agency": "Bakamla / PSDKP", "lon": 128.17, "lat": -3.69},
    {"name": "Pangkalan Tual / Arafura", "agency": "PSDKP", "lon": 132.75, "lat": -5.63},
]


def create_patrol_bases() -> None:
    features = [
        {
            "type": "Feature",
            "properties": {"name": b["name"], "agency": b["agency"]},
            "geometry": {"type": "Point", "coordinates": [b["lon"], b["lat"]]},
        }
        for b in PATROL_BASES
    ]
    geojson = {"type": "FeatureCollection", "features": features}
    BASES_OUT.parent.mkdir(parents=True, exist_ok=True)
    BASES_OUT.write_text(json.dumps(geojson, indent=2), encoding="utf-8")
    print(f"Berhasil membuat {len(features)} titik pangkalan patroli di {BASES_OUT}")


def fetch_gfw_events() -> None:
    load_dotenv(dotenv_path=ENV_PATH)
    token = os.getenv("GFW_API_TOKEN", "").strip()
    if not token:
        raise ValueError(f"GFW_API_TOKEN belum diisi di {ENV_PATH}!")

    url = "https://gateway.api.globalfishingwatch.org/v3/events"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    payload = {
        "datasets": [
            "public-global-loitering-events:latest",
            "public-global-encounters-events:latest",
        ],
        "startDate": "2026-11-01",
        "endDate": "2026-12-05",
        "region": {
            "dataset": "public-eez-areas",
            "id": 8492,
        },
    }

    print("Menarik data Events (Loitering & Encounters) di ZEE Indonesia...")
    resp = requests.post(
        url, headers=headers, json=payload, params={"offset": 0, "limit": 100}, timeout=60
    )
    if resp.status_code in (200, 201):
        data = resp.json()
        # Hapus metadata.geometry yang besar agar file JSON hasil olahan tetap ringan
        if isinstance(data.get("metadata"), dict):
            data["metadata"].pop("geometry", None)
        EVENTS_OUT.write_text(json.dumps(data, indent=2), encoding="utf-8")
        entries = data.get("entries", [])
        size_kb = EVENTS_OUT.stat().st_size / 1024
        print(
            f"Berhasil! Tersimpan di {EVENTS_OUT} "
            f"(total entries: {len(entries)}, ukuran: {size_kb:.1f} KB)"
        )
    else:
        raise RuntimeError(f"Request GFW Events gagal ({resp.status_code}): {resp.text}")


def main() -> None:
    create_patrol_bases()
    fetch_gfw_events()


if __name__ == "__main__":
    main()
