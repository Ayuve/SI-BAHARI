"""Fetch AIS-matched SAR detections and encounter events for baseline comparison."""

import json
import os
from pathlib import Path
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
MATCHED_OUT = BASE_DIR / "data" / "processed" / "sample_sar_matched_indonesia.json"
ENCOUNTERS_OUT = BASE_DIR / "data" / "processed" / "sample_encounters_indonesia.json"


def main() -> None:
    load_dotenv(dotenv_path=ENV_PATH)
    token = os.getenv("GFW_API_TOKEN", "").strip()
    if not token:
        raise ValueError(f"GFW_API_TOKEN kosong di {ENV_PATH}")

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    # 1. SAR AIS-matched (pembanding kapal legal/terpantau AIS)
    r_matched = requests.post(
        "https://gateway.api.globalfishingwatch.org/v3/4wings/report",
        headers=headers,
        params={
            "spatial-resolution": "HIGH",
            "temporal-resolution": "DAILY",
            "datasets[0]": "public-global-sar-presence:latest",
            "date-range": "2026-12-01,2026-12-05",
            "format": "JSON",
            "filters[0]": "matched='true'",
        },
        json={"region": {"dataset": "public-eez-areas", "id": 8492}},
        timeout=60,
    )
    r_matched.raise_for_status()
    MATCHED_OUT.write_text(json.dumps(r_matched.json(), indent=2), encoding="utf-8")
    print(f"SAR matched tersimpan: {MATCHED_OUT}")

    # 2. Encounters (pertemuan 2 kapal di laut / indikasi transshipment)
    r_enc = requests.post(
        "https://gateway.api.globalfishingwatch.org/v3/events",
        headers=headers,
        params={"offset": 0, "limit": 100},
        json={
            "datasets": ["public-global-encounters-events:latest"],
            "startDate": "2026-11-01",
            "endDate": "2026-12-05",
            "region": {"dataset": "public-eez-areas", "id": 8492},
        },
        timeout=60,
    )
    if r_enc.status_code not in (200, 201):
        raise RuntimeError(f"Encounters gagal ({r_enc.status_code}): {r_enc.text}")
    enc_data = r_enc.json()
    if isinstance(enc_data.get("metadata"), dict):
        enc_data["metadata"].pop("geometry", None)
    ENCOUNTERS_OUT.write_text(json.dumps(enc_data, indent=2), encoding="utf-8")
    print(
        f"Encounters tersimpan: {ENCOUNTERS_OUT} "
        f"(entries: {len(enc_data.get('entries', []))})"
    )


if __name__ == "__main__":
    main()
