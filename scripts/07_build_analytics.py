"""Run spatial risk scoring pipeline and print summary diagnostics."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.spatial_engine import build_spatial_analytics


def main() -> None:
    summary = build_spatial_analytics()
    t = summary["totals"]
    print("=== HASIL ANALISIS SPASIAL SI-BAHARI ===")
    print(f"Total Titik Dark Vessel : {t['dark_vessel_points']} ({t['dark_detections']} deteksi)")
    print(f"Total Deteksi AIS Match : {t['ais_matched_detections']}")
    print(f"Rasio Dark Vessel Nasional (berdasarkan deteksi SAR): {t['overall_dark_ratio_pct']}%")
    print(f"Alert KRITIS / Tinggi   : {t['critical_alerts']} / {t['high_alerts']}")
    print(f"Masuk Kawasan MPA       : {t['mpa_intrusions']}")
    print(f"Di Luar Koridor ALKI    : {t['outside_alki']}")
    print(f"Zona Frontier (<60 NM)  : {t['frontier_alerts']}")
    print(f"Total Events (Loit/Enc) : {t['events_total']} ({t['loitering_count']} / {t['encounters_count']})")
    print("\nTop 5 WPP Berdasarkan Alert Kritis/Tinggi:")
    for w in summary["wpp_ranking"][:5]:
        print(
            f"  - {w['wpp_code']}: {w['dark_vessels']} titik dark | "
            f"rasio dark {w['dark_ratio_pct']}% | MPA={w['mpa_intrusions']} | "
            f"Kritis/Tinggi={w['critical_or_high']} | Events={w['events_count']}"
        )


if __name__ == "__main__":
    main()
