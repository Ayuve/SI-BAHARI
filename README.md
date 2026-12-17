# SI-BAHARI — Maritime Domain Awareness & Dark Vessel Monitoring Platform

Platform pemantauan maritim berbasis **GeoAI, Analisis Spasial, dan Computer Vision SAR** untuk mendeteksi kapal tanpa sinyal AIS (*Dark Vessels*), intrusi kawasan konservasi laut, dan indikasi tumpahan minyak (*Oil Spill*) di wilayah **ZEE Indonesia**.

## Fitur Utama
- **Command Map & Alert Queue (`Leaflet.js`):** Peta interaktif multi-layer (ZEE Indonesia, Batas Maritim Terluar, 11 WPP-NRI, 439 Kawasan Konservasi Laut/MPA, 42 segmen ALKI, 8 Pangkalan Patroli Bakamla/PSDKP, Events Loitering & Encounters, serta titik Dark Vessel).
- **Explainable Spatial Risk Scoring (`0–100`):** Penilaian risiko otomatis menggunakan proyeksi metrik Indonesia (`aeqd`) & jarak geodesik `WGS84` dengan faktor: deteksi SAR tanpa AIS, intrusi MPA, posisi di luar koridor ALKI (`> 25 NM` sesuai PP No. 37/2002), zona perbatasan terluar ZEE (`< 60 NM`), dan pengelompokan target/event.
- **Patrol Dispatch Estimator & Workflow:** Menghitung jarak (`NM`) dan estimasi waktu tempuh (`ETA`, asumsi 22 knot) dari 3 pangkalan terdekat serta pengelolaan status investigasi alert.
- **Analitik WPP & Tren (`Chart.js`):** Perbandingan *Dark Vessel vs AIS-Matched* per WPP-NRI dan distribusi bendera kapal pada *Events*.
- **Lab Computer Vision Citra SAR (`Rasterio` + `OpenCV`):** Deteksi adaptif berbasis desibel (*CFAR-inspired*) pada citra **Sentinel-1 GRD GeoTIFF** dengan masking daratan berbasis backscatter lokal untuk mendeteksi kandidat kapal dan anomali gelap (*oil spill*).

## Sumber Data
- **Global Fishing Watch (GFW) API v3:** Deteksi kapal Sentinel-1 SAR (`matched='false'` & `matched='true'`) dan Events (*Loitering* & *Encounters*).
- **Marine Regions (`World EEZ v12`):** Poligon ZEE Indonesia (`MRGID: 8492`) & 49 segmen batas maritim terluar.
- **Copernicus Data Space Ecosystem (CDSE):** Citra Sentinel-1 GRD via Sentinel Hub Process API.
- **Badan Informasi Geospasial (BIG):** Jalur resmi Alur Laut Kepulauan Indonesia (ALKI).
- **UNEP-WCMC WDPCA (via HDX):** Poligon Kawasan Konservasi Laut (MPA) Indonesia.
- **WPP-NRI (571–718):** Digitasi batas WPP berdasarkan Permen-KP No. 18/2014 (`jalesveva/jayamahe`).

## Cara Menjalankan Secara Lokal

1. **Salin konfigurasi environment:**
   ```powershell
   copy .env.example .env
   ```
   Isi `GFW_API_TOKEN`, `CDSE_CLIENT_ID`, dan `CDSE_CLIENT_SECRET` di file `.env`.

2. **Buat virtual environment & install dependensi:**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. **Jalankan server web:**
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
   ```
   Buka `http://127.0.0.1:8000` di browser.
