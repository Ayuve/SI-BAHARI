"""Sync the latest 5-day Sentinel-1 SAR & 35-day AIS events from GFW API v3 and rebuild analytics."""

from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.services.spatial_engine import build_spatial_analytics

ENV_PATH = BASE_DIR / ".env"
PROCESSED_DIR = BASE_DIR / "data" / "processed"

GFW_4WINGS_URL = "https://gateway.api.globalfishingwatch.org/v3/4wings/report"
GFW_EVENTS_URL = "https://gateway.api.globalfishingwatch.org/v3/events"
IDN_EEZ_REGION = {"dataset": "public-eez-areas", "id": 8492}


def _find_latest_sar_date(headers: dict[str, str], ref_date: date, lookback_days: int = 14) -> date:
    probe_start = (ref_date - timedelta(days=lookback_days)).isoformat()
    probe_end = ref_date.isoformat()
    resp = requests.post(
        GFW_4WINGS_URL,
        headers=headers,
        params={
            "spatial-resolution": "LOW",
            "temporal-resolution": "DAILY",
            "datasets[0]": "public-global-sar-presence:latest",
            "date-range": f"{probe_start},{probe_end}",
            "format": "JSON",
            "filters[0]": "matched='false'",
        },
        json={"region": IDN_EEZ_REGION},
        timeout=60,
    )
    resp.raise_for_status()
    entries = resp.json().get("entries", [])
    dates_found: list[str] = []
    for entry in entries:
        for rows in entry.values():
            for row in rows:
                d = row.get("date")
                if d and int(row.get("detections", 0)) > 0:
                    dates_found.append(str(d)[:10])
    if not dates_found:
        raise RuntimeError(
            f"Tidak ditemukan deteksi SAR Indonesia pada rentang {probe_start} s.d. {probe_end}."
        )
    return date.fromisoformat(max(dates_found))


def _fetch_sar_report(
    headers: dict[str, str], start_date: date, end_date: date, matched: bool
) -> dict:
    resp = requests.post(
        GFW_4WINGS_URL,
        headers=headers,
        params={
            "spatial-resolution": "HIGH",
            "temporal-resolution": "DAILY",
            "datasets[0]": "public-global-sar-presence:latest",
            "date-range": f"{start_date.isoformat()},{end_date.isoformat()}",
            "format": "JSON",
            "filters[0]": f"matched='{'true' if matched else 'false'}'",
        },
        json={"region": IDN_EEZ_REGION},
        timeout=90,
    )
    resp.raise_for_status()
    data = resp.json()
    entries = data.get("entries", [])
    if not entries:
        raise RuntimeError(
            f"GFW 4wings mengembalikan entries kosong (matched={matched}, {start_date}..{end_date})."
        )
    return data


def _fetch_events(
    headers: dict[str, str], datasets: list[str], start_date: date, end_date: date, limit: int = 100
) -> dict:
    resp = requests.post(
        GFW_EVENTS_URL,
        headers=headers,
        params={"offset": 0, "limit": limit},
        json={
            "datasets": datasets,
            "startDate": start_date.isoformat(),
            "endDate": end_date.isoformat(),
            "region": IDN_EEZ_REGION,
        },
        timeout=90,
    )
    if resp.status_code not in (200, 201):
        raise RuntimeError(f"GFW Events gagal ({resp.status_code}): {resp.text[:400]}")
    data = resp.json()
    if isinstance(data.get("metadata"), dict):
        data["metadata"].pop("geometry", None)
    return data


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync latest GFW SAR & Events for SI-BAHARI.")
    parser.add_argument("--sar-days", type=int, default=5, help="Jumlah hari window SAR (default: 5)")
    parser.add_argument("--event-days", type=int, default=35, help="Jumlah hari window Events (default: 35)")
    parser.add_argument("--sar-start", type=str, default=None, help="Override tanggal mulai SAR (YYYY-MM-DD)")
    parser.add_argument("--sar-end", type=str, default=None, help="Override tanggal akhir SAR (YYYY-MM-DD)")
    args = parser.parse_args()

    if ENV_PATH.exists():
        load_dotenv(dotenv_path=ENV_PATH)
    token = os.getenv("GFW_API_TOKEN", "").strip()
    if not token:
        raise ValueError("GFW_API_TOKEN belum diset di environment atau .env!")

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    if args.sar_start and args.sar_end:
        sar_start = date.fromisoformat(args.sar_start)
        sar_end = date.fromisoformat(args.sar_end)
    else:
        today_utc = datetime.now(timezone.utc).date()
        sar_end = _find_latest_sar_date(headers, today_utc)
        sar_start = sar_end - timedelta(days=max(args.sar_days - 1, 0))

    event_start = sar_end - timedelta(days=max(args.event_days - 1, 1))
    print(f"Syncing GFW SAR ({sar_start}..{sar_end}) & Events ({event_start}..{sar_end})...")

    sar_dark = _fetch_sar_report(headers, sar_start, sar_end, matched=False)
    sar_matched = _fetch_sar_report(headers, sar_start, sar_end, matched=True)
    encounters = _fetch_events(
        headers,
        ["public-global-encounters-events:latest"],
        event_start,
        sar_end,
    )
    events = _fetch_events(
        headers,
        ["public-global-loitering-events:latest", "public-global-encounters-events:latest"],
        event_start,
        sar_end,
    )

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    (PROCESSED_DIR / "sample_sar_indonesia.json").write_text(
        json.dumps(sar_dark, indent=2), encoding="utf-8"
    )
    (PROCESSED_DIR / "sample_sar_matched_indonesia.json").write_text(
        json.dumps(sar_matched, indent=2), encoding="utf-8"
    )
    (PROCESSED_DIR / "sample_encounters_indonesia.json").write_text(
        json.dumps(encounters, indent=2), encoding="utf-8"
    )
    (PROCESSED_DIR / "sample_events_indonesia.json").write_text(
        json.dumps(events, indent=2), encoding="utf-8"
    )

    period_label = f"{sar_start} s.d. {sar_end} (SAR) & {event_start} s.d. {sar_end} (Events)"
    summary = build_spatial_analytics(period_label=period_label)
    t = summary["totals"]
    print(
        f"Sync selesai! Periode: {summary['period']} | "
        f"Dark points: {t['dark_vessel_points']} ({t['dark_detections']} deteksi) | "
        f"Kritis/Tinggi: {t['critical_alerts']}/{t['high_alerts']} | "
        f"Events: {t['events_total']}"
    )


if __name__ == "__main__":
    main()
