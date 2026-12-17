"""Test fetching Sentinel-1 SAR unmatched (dark vessel) report for Indonesia EEZ from GFW API v3."""

import json
import os
from pathlib import Path
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
OUT_PATH = BASE_DIR / "data" / "processed" / "sample_sar_indonesia.json"


def main() -> None:
    load_dotenv(dotenv_path=ENV_PATH)
    token = os.getenv("GFW_API_TOKEN", "").strip()
    if not token:
        raise ValueError(f"GFW_API_TOKEN belum diisi atau kosong di {ENV_PATH}!")

    url = "https://gateway.api.globalfishingwatch.org/v3/4wings/report"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    params = {
        "spatial-resolution": "HIGH",
        "temporal-resolution": "DAILY",
        "datasets[0]": "public-global-sar-presence:latest",
        "date-range": "2026-12-01,2026-12-05",
        "format": "JSON",
        "filters[0]": "matched='false'",
    }
    payload = {
        "region": {
            "dataset": "public-eez-areas",
            "id": 8492,
        }
    }

    print("Menarik data SAR Dark Vessels (ZEE Indonesia, MRGID 8492) dari GFW API...")
    resp = requests.post(url, headers=headers, params=params, json=payload, timeout=60)

    if resp.status_code == 200:
        data = resp.json()
        OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        OUT_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
        entries = data.get("entries", [])
        print(f"Berhasil! Tersimpan di {OUT_PATH} (jumlah entries root: {len(entries)})")
    else:
        raise RuntimeError(f"Request GFW gagal ({resp.status_code}): {resp.text}")


if __name__ == "__main__":
    main()
