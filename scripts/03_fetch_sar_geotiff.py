"""Fetch a small cropped Sentinel-1 GRD GeoTIFF via CDSE Sentinel Hub Process API."""

import os
from pathlib import Path
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
OUT_PATH = BASE_DIR / "data" / "raw" / "sample_sentinel1_batam.tif"

TOKEN_URL = (
    "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
)
PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process"


def get_cdse_token(client_id: str, client_secret: str) -> str:
    resp = requests.post(
        TOKEN_URL,
        data={
            "grant_type": "client_credentials",
            "client_id": client_id,
            "client_secret": client_secret,
        },
        timeout=30,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Gagal ambil token CDSE ({resp.status_code}): {resp.text}")
    return resp.json()["access_token"]


def main() -> None:
    load_dotenv(dotenv_path=ENV_PATH)
    client_id = os.getenv("CDSE_CLIENT_ID", "").strip()
    client_secret = os.getenv("CDSE_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        raise ValueError(
            f"CDSE_CLIENT_ID / CDSE_CLIENT_SECRET belum diisi di {ENV_PATH}!"
        )

    print("Mengambil OAuth2 token CDSE...")
    access_token = get_cdse_token(client_id, client_secret)

    evalscript = """//VERSION=3
function setup() {
  return {
    input: ["VV"],
    output: { id: "default", bands: 1, sampleType: "FLOAT32" }
  };
}
function evaluatePixel(samples) {
  return [samples.VV];
}
"""

    # Area kecil sekitar Perairan Batam / Selat Singapura (banyak kapal untuk uji CV)
    payload = {
        "input": {
            "bounds": {
                "bbox": [103.85, 1.12, 104.05, 1.28],
                "properties": {
                    "crs": "http://www.opengis.net/def/crs/EPSG/0/4326"
                },
            },
            "data": [
                {
                    "type": "sentinel-1-grd",
                    "dataFilter": {
                        "timeRange": {
                            "from": "2026-11-15T00:00:00Z",
                            "to": "2026-12-15T23:59:59Z",
                        }
                    },
                    "processing": {"orthorectify": True},
                }
            ],
        },
        "output": {
            "width": 512,
            "height": 512,
            "responses": [
                {"identifier": "default", "format": {"type": "image/tiff"}}
            ],
        },
        "evalscript": evalscript,
    }

    print("Mengunduh potongan GeoTIFF Sentinel-1 (512x512)...")
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "image/tiff",
    }
    resp = requests.post(PROCESS_URL, headers=headers, json=payload, timeout=90)

    if resp.status_code == 200:
        OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        OUT_PATH.write_bytes(resp.content)
        size_kb = OUT_PATH.stat().st_size / 1024
        print(f"Berhasil! GeoTIFF tersimpan di {OUT_PATH} ({size_kb:.1f} KB)")
    else:
        raise RuntimeError(f"Request Process API gagal ({resp.status_code}): {resp.text}")


if __name__ == "__main__":
    main()
